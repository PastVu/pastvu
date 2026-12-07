/**
 * Copyright: The PastVu contributors.
 * GNU Affero General Public License v3.0+ (see COPYING or https://www.gnu.org/licenses/agpl.txt)
 */

import _ from 'lodash';
import { Schema } from 'mongoose';
import constants from '../controllers/constants';
import { registerModel } from '../controllers/connection';

export let Photo = null;
export let PhotoMap = null;
export let PaintingMap = null;
export let PhotoHistory = null;
export let PhotoConveyer = null;
export let PhotoConveyerError = null;
export let STPhotoConveyer = null;

const FragmentSchema = new Schema({
    cid: { type: Number }, // Comment cid

    l: { type: Number }, // Left percent
    t: { type: Number }, // Top percent
    w: { type: Number }, // Width percent
    h: { type: Number },  // Height percent

    del: { type: Boolean }, // Flag that fragment's comment has been deleted
});

const PhotoSchema = new Schema({
    cid: { type: Number, index: { unique: true } },
    user: { type: Schema.Types.ObjectId, ref: 'User', index: true },

    type: { type: Number, 'default': constants.photo.type.PHOTO, index: true }, // 1 - Photo, 2 - Painting

    s: { type: Number, index: true }, // Photo's status (listed in constants)
    stdate: { type: Date }, // Time of setting current photo status

    // Load time
    ldate: { type: Date, 'default': Date.now, required: true, index: true },
    // Activation time
    adate: { type: Date, sparse: true },
    // Time fo sort (for example, new photo must be always at top of user gallery)
    sdate: { type: Date, 'default': Date.now, required: true, index: true },
    // Last change time, indexed for gallery sorting by last action
    cdate: { type: Date, index: true },
    // Time of the latest not removed comment, for gallery sorting by last comment.
    // Not sparse: MongoDB can't use sparse index to sort query that doesn't filter on this field
    lcomdate: { type: Date, index: true },
    // Time of last change, which used for notifying user about change
    // cdate - shows change time of many attributes (including status),
    // whereas ucdate tracks only human-readable attributes
    ucdate: { type: Date },

    // Coordinates, [lng, lat]
    geo: { type: [Number], index: '2dsphere' },

    // Randomize selection if needed (gallery flip coin mode)
    // We use 2d index here as random coordinates may not be valid lng/lat values.
    r2d: { type: [Number], index: '2d' },

    // Нельзя сделать array вхождений в регионы, так как индекс по массивам не эффективен
    // http://docs.mongodb.org/manual/faq/indexes/#can-i-use-a-multi-key-index-to-support-a-query-for-a-whole-array
    // Поэтому делаем избыточные поля на каждый уровень региона, со sparse индексом
    r0: { type: Number, sparse: true },
    r1: { type: Number, sparse: true },
    r2: { type: Number, sparse: true },
    r3: { type: Number, sparse: true },
    r4: { type: Number, sparse: true },
    r5: { type: Number, sparse: true },

    // File name with path, for example, 'i/n/o/ino6k6k6yz.jpg'
    path: { type: String, required: true }, // Path to file in filesystem, for example 'i/n/o/ino6k6k6yz.jpg'
    file: { type: String, required: true }, // Url to file, can contain parameters, for example 'i/n/o/ino6k6k6yz.jpg?s=abcdef' to reset users cache

    filename: { type: String }, // Original filename at upload time (with extension), immutable. HTML-escaped.

    mime: { type: String }, // like 'image/jpeg'
    format: { type: String }, // like 'JPEG', 'Zip'(png)
    sign: { type: String }, // Signature of original image
    signs: { type: String }, // Signature of converted standart size image
    size: { type: Number },
    w: { type: Number }, // Original width
    h: { type: Number }, // Original height
    ws: { type: Number }, // Standard width
    hs: { type: Number }, // Standard height
    waterh: { type: Number }, // Original size watermark height
    waterhs: { type: Number }, // Standard size watermark height

    watersignIndividual: { type: Boolean }, // Set individual watermark (not from user profile settings)
    watersignOption: { type: Schema.Types.Mixed }, // Watermark individual option, appended to photo
    watersignCustom: { type: String }, // Individual user text on watermark (except photo url)
    watersignText: { type: String }, // Current sign on watermark
    // Time when current sign on watermark appended in the moment of last convert. If undefined - not yet appended
    watersignTextApplied: { type: Date },

    // Set individual setting to prohibit others download origin of this photo (not from user profile settings)
    disallowDownloadOriginIndividual: { type: Boolean },
    disallowDownloadOrigin: { type: Boolean }, // Individual setting to prohibit others download origin of this photo

    nowaterchange: { type: Boolean }, // Prohibit by admin of watersign and download individual setting changing

    dir: { type: String },
    title: { type: String },
    year: { type: Number },
    year2: { type: Number },
    y: { type: String },
    address: { type: String },
    desc: { type: String },
    source: { type: String },
    author: { type: String },

    conv: { type: Boolean }, // Converting now
    convqueue: { type: Boolean }, // In the queue for conversion
    converted: { type: Date, sparse: true }, // Last convertion stamp

    vdcount: { type: Number, index: true }, // Views per day
    vwcount: { type: Number, index: true }, // Views per week
    vcount: { type: Number, index: true }, // Total views
    ccount: { type: Number, index: true }, // Number of comments
    cdcount: { type: Number }, // Number of deleted comments
    frags: [FragmentSchema], // Array of comment's fragments

    nocomments: { type: Boolean }, // Prohibit commentation
});

// In the main collection if photo do indexing to select on the map by year
// Compound index http://docs.mongodb.org/manual/core/geospatial-indexes/#compound-geospatial-indexes
PhotoSchema.index({ geo: '2dsphere', year: 1 });
PhotoSchema.index({ r2d: '2d', s: 1 });
PhotoSchema.index({ r0: 1, sdate: 1 });
PhotoSchema.index({ r1: 1, sdate: 1 });
PhotoSchema.index({ r2: 1, sdate: 1 });
PhotoSchema.index({ r3: 1, sdate: 1 });
PhotoSchema.index({ r4: 1, sdate: 1 });
PhotoSchema.index({ r5: 1, sdate: 1 });

const PhotoHistSchema = new Schema(
    {
        cid: { type: Number, index: true },
        stamp: { type: Date, 'default': Date.now, required: true },
        user: { type: Schema.Types.ObjectId, ref: 'User' },
        role: { type: Number }, // Реализуемая на момент операции роль пользователя. Например, если это модератор
        roleregion: { type: Number }, // Регион реализуемой роли
        reason: {
            cid: { type: Number },
            desc: { type: String },
        },
        values: { type: Schema.Types.Mixed },  // Значения полей, установленные в этот stamp
        add: { type: [String] }, // Список добавившихся полей
        del: { type: [String] }, // Список удаленных полей
        diff: { type: Schema.Types.Mixed }, // Diff для некоторых полей, изменившихся в этой записи
        restoreStamp: { type: Date }, // History record stamp that change is restoring.
    },
    { collection: 'photos_history', strict: true, versionKey: false }
);
const PhotoMapSchema = new Schema(
    {
        cid: { type: Number, index: { unique: true } },
        geo: { type: [Number], index: '2dsphere' },
        file: { type: String, required: true },
        dir: { type: String },
        title: { type: String, 'default': '' },
        year: { type: Number, 'default': constants.photo.years[constants.photo.type.PHOTO].max },
        year2: { type: Number, 'default': constants.photo.years[constants.photo.type.PHOTO].max },
    },
    { collection: 'photos_map', strict: true }
);
const PaintingMapSchema = new Schema(
    {
        cid: { type: Number, index: { unique: true } },
        geo: { type: [Number], index: '2dsphere' },
        file: { type: String, required: true },
        dir: { type: String },
        title: { type: String, 'default': '' },
        year: { type: Number, 'default': constants.photo.years[constants.photo.type.PAINTING].max },
        year2: { type: Number, 'default': constants.photo.years[constants.photo.type.PAINTING].max },
    },
    { collection: 'paintings_map', strict: true }
);

const PhotoConveyerSchema = new Schema(
    {
        cid: { type: Number, index: true },
        priority: { type: Number, required: true },
        added: { type: Date, 'default': Date.now, required: true },
        protect: { type: Boolean }, // Protect files in public folder by covering it with 'not available' caption
        webpOnly: { type: Boolean },
        converting: { type: Boolean },
    },
    {
        collection: 'photos_conveyer',
        strict: true,
    }
);

PhotoConveyerSchema.index({ priority: 1, added: 1 });

// Errors in convertation
const PhotoConveyerErrorSchema = new Schema(
    {
        cid: { type: String, index: true },
        added: { type: Date },
        stamp: { type: Date, 'default': Date.now },
        error: { type: String },
    },
    { collection: 'photos_conveyer_errors', strict: true }
);

// Statistic about conveyer
const STPhotoConveyerSchema = new Schema(
    {
        stamp: { type: Date, 'default': Date.now, required: true, index: true },
        clength: { type: Number }, // Maximum conveyer length at stamp time
        converted: { type: Number }, // Converted photos at stamp time
    },
    { strict: true }
);

PhotoSchema.pre('save', function (next) {
    if (this.isModified('year') || this.isModified('year2')) {
        // Fill aggregated year field. '—' here is em (long) dash '&mdash;' (not hyphen or minus)
        if (_.isNumber(this.year) && _.isNumber(this.year2) && this.year && this.year2) {
            let y = String(Math.abs(this.year));

            if (this.year < 0) {
                y += ' BC';
            } else if (this.year < 1000) {
                y += ' AD';
            }

            if (this.year2 !== this.year) {
                y += `${this.year < 1000 ? ' ' : ''}—${Math.abs(this.year2)}`;

                if (this.year2 < 0) {
                    y += ' BC';
                } else if (this.year2 < 1000) {
                    y += ' AD';
                }
            }

            this.y = y;
        } else {
            this.y = undefined;
        }
    }

    return next();
});

registerModel(db => {
    Photo = db.model('Photo', PhotoSchema);
    PhotoMap = db.model('PhotoMap', PhotoMapSchema);
    PaintingMap = db.model('PaintingMap', PaintingMapSchema);
    PhotoHistory = db.model('PhotoHistory', PhotoHistSchema);

    PhotoConveyer = db.model('PhotoConveyer', PhotoConveyerSchema);
    PhotoConveyerError = db.model('PhotoConveyerError', PhotoConveyerErrorSchema);
    STPhotoConveyer = db.model('STPhotoConveyer', STPhotoConveyerSchema);
});
