/**
 * Copyright: The PastVu contributors.
 * GNU Affero General Public License v3.0+ (see COPYING or https://www.gnu.org/licenses/agpl.txt)
 */

import { Photo } from '../../models/Photo';
import photo, { parseFilter } from '../photo.js';
import testHelpers from '../../tests/testHelpers';

describe('gallery sort filter', () => {
    it('default sort - no sort param in filter string', () => {
        const result = parseFilter('');

        expect(result.sort).toBeUndefined();
    });

    it('sort by upload date (ldate)', () => {
        const result = parseFilter('sort!ldate');

        expect(result.sort).toBe('ldate');
    });

    it('sort by last action (cdate)', () => {
        const result = parseFilter('sort!cdate');

        expect(result.sort).toBe('cdate');
    });

    it('sort by last comment (lcomdate)', () => {
        const result = parseFilter('sort!lcomdate');

        expect(result.sort).toBe('lcomdate');
    });

    it('invalid sort field is rejected', () => {
        const result = parseFilter('sort!hacked');

        expect(result.sort).toBeUndefined();
    });
});

describe('gallery sort order', () => {
    const day = n => new Date(Date.UTC(2020, 0, n));

    beforeEach(async () => {
        const owner = await testHelpers.createUser({ login: 'owner1' });

        // Each date field gives its own order of photos 1, 2, 3
        await Photo.create([
            { sdate: day(3), ldate: day(1), cdate: day(2), lcomdate: day(3) },
            { sdate: day(2), ldate: day(3), cdate: day(1) }, // Never commented
            { sdate: day(1), ldate: day(2), cdate: day(3), lcomdate: day(1) },
        ].map((dates, i) => ({ cid: i + 1, user: owner._id, s: 5, path: `p${i + 1}`, file: `p${i + 1}`, ...dates })));

        photo.handshake = { usObj: { registered: false, photoFilterTypes: [] } };
    });

    afterEach(() => {
        delete photo.handshake;
    });

    const giveGallery = filterString => photo.givePhotos({ filter: parseFilter(filterString), options: {} });

    it.each([
        ['', [1, 2, 3], undefined],
        ['sort!ldate', [2, 3, 1], 'ldate'],
        ['sort!cdate', [3, 1, 2], 'cdate'],
        ['sort!lcomdate', [1, 3, 2], 'lcomdate'], // Photos without comments go last
        ['sort!hacked', [1, 2, 3], undefined],
    ])('filter "%s" gives photos %j and returns sort %s back', async (filterString, cids, sort) => {
        expect.assertions(2);

        const { photos, filter } = await giveGallery(filterString);

        expect(photos.map(p => p.cid)).toStrictEqual(cids);
        // Client restores sort control from returned filter, so it must be echoed
        expect(filter.sort).toBe(sort);
    });
});
