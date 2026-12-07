/**
 * Copyright: The PastVu contributors.
 * GNU Affero General Public License v3.0+ (see COPYING or https://www.gnu.org/licenses/agpl.txt)
 */

const BATCH_SIZE = 1000;

/**
 * Fill photos.lcomdate (time of the latest not removed comment) for photos commented before this field
 * was introduced, so gallery sorting by last comment includes them.
 */
module.exports = {
    async up(db) {
        const photos = db.collection('photos');
        const cursor = db.collection('comments').aggregate([
            { $match: { del: null } },
            { $group: { _id: '$obj', lcomdate: { $max: '$stamp' } } },
        ], { allowDiskUse: true });

        let ops = [];
        let count = 0;

        for await (const { _id, lcomdate } of cursor) {
            // Don't overwrite newer value, set by a comment created while migration is running
            ops.push({ updateOne: { filter: { _id, lcomdate: { $not: { $gte: lcomdate } } }, update: { $set: { lcomdate } } } });

            if (ops.length === BATCH_SIZE) {
                count += (await photos.bulkWrite(ops, { ordered: false })).modifiedCount;
                ops = [];
            }
        }

        if (ops.length) {
            count += (await photos.bulkWrite(ops, { ordered: false })).modifiedCount;
        }

        console.log(`Set lcomdate for ${count} photos`);
    },

    async down(db) {
        await db.collection('photos').updateMany({ lcomdate: { $exists: true } }, { $unset: { lcomdate: 1 } });
    },
};
