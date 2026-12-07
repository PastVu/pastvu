/**
 * Copyright: The PastVu contributors.
 * GNU Affero General Public License v3.0+ (see COPYING or https://www.gnu.org/licenses/agpl.txt)
 */

import { Comment, CommentN } from '../../models/Comment';
import { Photo } from '../../models/Photo';
import admin from '../admin';
import comment from '../comment';
import testHelpers from '../../tests/testHelpers';

describe('comment', () => {
    beforeEach(async () => {
        // Mock non-registerd user handshake.
        admin.handshake = { 'usObj': { 'isAdmin': true } };
    });

    afterEach(() => {
        // Delete handshake.
        delete admin.handshake;
    });

    describe('create for news', () => {
        let news;

        beforeEach(async () => {
            const data = { pdate: new Date(), 'title': 'Test news', 'txt': 'Test news content' };

            ({ news } = await admin.saveOrCreateNews(data));

            const user = await testHelpers.createUser({ login: 'user1', pass: 'pass1' });

            // Mock non-registered user handshake.
            comment.handshake = { 'usObj': { 'isAdmin': true, 'registered': true, user } };
        });

        afterEach(() => {
            // Delete handshake.
            delete comment.handshake;
        });

        it('create', async () => {
            expect.assertions(3);

            const data = { txt: 'news comment', type: 'news', obj: news.cid };

            // Create two comments.
            const result = await comment.create(data);

            expect(result.comment.txt).toMatch(data.txt);
            expect(result.comment.user).toMatch('user1');

            await expect(CommentN.countDocuments({ obj: news })).resolves.toBe(1);
        });
    });

    describe('retrive', () => {
        let news;

        beforeEach(async () => {
            const data = { pdate: new Date(), 'title': 'Test news', 'txt': 'Test news content' };

            ({ news } = await admin.saveOrCreateNews(data));

            const user = await testHelpers.createUser({ login: 'user1', pass: 'pass1' });

            // Mock non-registered user handshake.
            comment.handshake = { 'usObj': { 'isAdmin': true, 'registered': true, user } };
        });

        afterEach(() => {
            // Delete handshake.
            delete comment.handshake;
        });

        it('give news comments for user', async () => {
            expect.assertions(5);

            const data = { txt: 'news comment', type: 'news', obj: news.cid };

            // Create 4 comments.
            await comment.create(data);

            const comment1 = await comment.create(data);

            data.parent = comment1.comment.cid;
            data.level = comment1.comment.level + 1;

            const comment2 = await comment.create(data);

            data.parent = comment2.comment.cid;
            data.level = comment2.comment.level + 1;

            await comment.create(data);

            // Sanity check.
            await expect(CommentN.countDocuments({ obj: news })).resolves.toBe(4);

            const comments = await comment.giveForUser({ login: 'user1', type: 'news' });

            expect(comments.type).toMatch('news');
            expect(comments.countActive).toBe(4);
            expect(comments.objs[news.cid].cid).toStrictEqual(news.cid);
            expect(comments.objs[news.cid].ccount).toBe(4);
        });
    });

    describe('photo last comment date (lcomdate)', () => {
        let photo;

        beforeEach(async () => {
            const user = await testHelpers.createUser({ login: 'admin1' });
            const usObj = testHelpers.goOnline(user);

            usObj.isAdmin = true;
            [photo] = await testHelpers.createPhotos(user, [5]);

            comment.handshake = { usObj };
            // comment controller gets photo document through photo.find
            comment.call = jest.fn(async (name, { query }) => Photo.findOne(query).exec()); //eslint-disable-line jest/prefer-spy-on
        });

        afterEach(() => {
            delete comment.handshake;
            delete comment.call;
            testHelpers.clearOnline();
        });

        const getLcomdate = async () => (await Photo.findById(photo._id, { lcomdate: 1 }).lean()).lcomdate;
        const getStamp = async cid => (await Comment.findOne({ cid }, { stamp: 1 }).lean()).stamp;
        const removeComment = cid => comment.remove({ cid, type: 'photo', reason: { desc: 'test' } });

        it('is set to the stamp of the latest comment on create', async () => {
            expect.assertions(2);

            const { comment: first } = await comment.create({ txt: 'first', type: 'photo', obj: photo.cid });

            await expect(getLcomdate()).resolves.toStrictEqual(await getStamp(first.cid));

            const { comment: second } = await comment.create({ txt: 'second', type: 'photo', obj: photo.cid });

            await expect(getLcomdate()).resolves.toStrictEqual(await getStamp(second.cid));
        });

        it('falls back to the previous comment on remove and is unset when none left', async () => {
            expect.assertions(2);

            const { comment: first } = await comment.create({ txt: 'first', type: 'photo', obj: photo.cid });
            const { comment: second } = await comment.create({ txt: 'second', type: 'photo', obj: photo.cid });

            await removeComment(second.cid);

            await expect(getLcomdate()).resolves.toStrictEqual(await getStamp(first.cid));

            await removeComment(first.cid);

            await expect(getLcomdate()).resolves.toBeUndefined();
        });

        it('returns to the restored comment on restore', async () => {
            expect.assertions(1);

            await comment.create({ txt: 'first', type: 'photo', obj: photo.cid });

            const { comment: second } = await comment.create({ txt: 'second', type: 'photo', obj: photo.cid });

            await removeComment(second.cid);
            await comment.restore({ cid: second.cid, type: 'photo' });

            await expect(getLcomdate()).resolves.toStrictEqual(await getStamp(second.cid));
        });
    });
});
