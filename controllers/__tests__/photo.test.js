/**
 * Copyright: The PastVu contributors.
 * GNU Affero General Public License v3.0+ (see COPYING or https://www.gnu.org/licenses/agpl.txt)
 */

import { Photo, PhotoHistory } from '../../models/Photo';
import photo, { buildPhotosQuery } from '../photo';
import * as regionController from '../region';
import constants from '../constants';
import testHelpers from '../../tests/testHelpers';

describe('photo', () => {
    describe('giveObjHist - original filename', () => {
        const cid = 100500;
        const filename = 'IMG_20030714_grandma.jpg';
        let owner;

        beforeEach(async () => {
            owner = await testHelpers.createUser({ login: 'owner1' });

            // Earliest history entry represents the upload moment with empty
            // values (this is what saveHistory creates on first edit).
            await PhotoHistory.create({ cid, user: owner._id, stamp: new Date('2020-01-01'), values: {} });

            // photo.find is reached via this.call; return a photo carrying the
            // immutable original filename.
            photo.call = jest.fn(async () => ({ cid, user: owner._id, s: 5, ldate: new Date('2019-12-31'), filename })); //eslint-disable-line jest/prefer-spy-on
        });

        afterEach(() => {
            delete photo.call;
            delete photo.handshake;
        });

        it('shows original filename to the photo owner', async () => {
            expect.assertions(2);

            photo.handshake = { usObj: { registered: true, user: owner } };

            const result = await photo.giveObjHist({ cid, fetchId: 1 });

            expect(result.hists).toHaveLength(1);
            expect(result.hists[0].values.filename).toBe(filename);
        });

        it('shows original filename to a moderator/admin', async () => {
            expect.assertions(2);

            const admin = await testHelpers.createUser({ login: 'admin1' });

            photo.handshake = { usObj: { registered: true, isAdmin: true, user: admin } };

            const result = await photo.giveObjHist({ cid, fetchId: 1 });

            expect(result.hists).toHaveLength(1);
            expect(result.hists[0].values.filename).toBe(filename);
        });

        it('hides original filename from a non-owner, non-moderator', async () => {
            expect.assertions(1);

            const stranger = await testHelpers.createUser({ login: 'stranger1' });

            photo.handshake = { usObj: { registered: true, user: stranger } };

            const result = await photo.giveObjHist({ cid, fetchId: 1 });
            const entriesWithFilename = result.hists.filter(h => h.values).filter(h => 'filename' in h.values);

            expect(entriesWithFilename).toHaveLength(0);
        });

        it('hides original filename from an unregistered visitor', async () => {
            expect.assertions(1);

            photo.handshake = { usObj: { registered: false } };

            const result = await photo.giveObjHist({ cid, fetchId: 1 });
            const entriesWithFilename = result.hists.filter(h => h.values).filter(h => 'filename' in h.values);

            expect(entriesWithFilename).toHaveLength(0);
        });

        it('shows original filename on the synthetic entry when no history exists yet', async () => {
            expect.assertions(2);

            await PhotoHistory.deleteMany({ cid });

            photo.handshake = { usObj: { registered: true, user: owner } };

            const result = await photo.giveObjHist({ cid, fetchId: 1 });

            expect(result.hists).toHaveLength(1);
            expect(result.hists[0].values.filename).toBe(filename);
        });
    });

    describe('buildPhotosQuery - regional moderator', () => {
        const { PUBLIC, READY } = constants.photo.status;
        const country = { cid: 1, parents: [] };
        const moderated = { cid: 2, parents: [1] };
        const notModerated = { cid: 3, parents: [1] };
        const regions = new Map([country, moderated, notModerated].map(region => [region.cid, region]));
        let iAm;

        beforeEach(async () => {
            jest.spyOn(regionController, 'getRegionsArrPublicFromCache')
                .mockImplementation(cids => cids.map(cid => regions.get(cid)));

            const { rhash, rquery } = regionController.buildQuery([moderated]);

            iAm = {
                registered: true,
                isModerator: true,
                user: { role: 5, regions: [], mod_regions: [moderated] },
                mod_rhash: rhash,
                mod_rquery: rquery,
                mod_regions_equals: false,
                photoFilterTypes: [],
            };

            // Insert bypassing the model, as only fields used in the query matter.
            await Photo.collection.insertMany([
                { cid: 21, s: PUBLIC, r0: 1, r1: 2 },
                { cid: 22, s: READY, r0: 1, r1: 2 },
                { cid: 31, s: PUBLIC, r0: 1, r1: 3 },
                { cid: 32, s: READY, r0: 1, r1: 3 },
            ]);
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        it.each([
            ['public', [2, 3], [PUBLIC], [21, 31]],
            ['ready', [2, 3], [READY], [22]],
            ['public and ready', [2, 3], [PUBLIC, READY], [21, 22, 31]],
            ['public and ready within parent region', [1], [PUBLIC, READY], [21, 22, 31]],
        ])('gives %s photos of selected regions', async (name, r, s, expected) => {
            expect.assertions(2);

            const result = buildPhotosQuery({ r, s, t: null }, undefined, iAm);
            const photos = await Photo.find(result.query, { _id: 0, cid: 1 }, { lean: true, sort: { cid: 1 } }).exec();

            expect(photos.map(({ cid }) => cid)).toStrictEqual(expected);
            expect(result.s).toStrictEqual(s);
        });
    });
});
