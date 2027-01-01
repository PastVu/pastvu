/**
 * Copyright: The PastVu contributors.
 * GNU Affero General Public License v3.0+ (see COPYING or https://www.gnu.org/licenses/agpl.txt)
 */

import ms from 'ms';
import moment from 'moment';
import log4js from 'log4js';
import config from './config';
import connectDb, { waitDb, syncAllIndexes } from './controllers/connection';
import { checkPendingMigrations } from './controllers/migration';
import { archiveExpiredSessions, calcUserStats } from './controllers/_session';
import { convertPhotosAll } from './controllers/converter';
import { clusterPhotosAll } from './controllers/cluster';
import { calcRegionStats } from './controllers/region';
import { createQueue } from './controllers/queue';

import './controllers/systemjs';

const logger = log4js.getLogger('worker');

export async function configure(startStamp) {
    logger.info('Application Hash: ' + config.hash);

    // Perform migration.
    await checkPendingMigrations(true);

    await connectDb({
        redis: config.redis,
        mongo: { uri: config.mongo.connection, maxPoolSize: config.mongo.pool },
        logger,
    });

    moment.locale(config.lang); // Set global language for momentjs

    logger.info(`Worker started up in ${(Date.now() - startStamp) / 1000}s`);

    return waitDb.then(() => {
        logger.info('Syncing indexes defined in model schemas to MongoDB.');

        return syncAllIndexes();
    }).then(() => Promise.all([setupSessionQueue(), setupUserJobsQueue()]));
}

/**
 * Setup queue for session jobs.
 */
function setupSessionQueue() {
    return createQueue('session').then(sessionQueue => {
        // session.archiveExpiredSessions
        sessionQueue.process('archiveExpiredSessions', job => archiveExpiredSessions(job.data));

        // session.calcUserStats
        sessionQueue.process('calcUserStats', job => calcUserStats(job.data));

        return Promise.all([
            sessionQueue.upsertJobScheduler('archiveExpiredSessions', { every: ms('5m') }, {
                opts: {
                    removeOnComplete: 2, // Keep completed jobs available to the frontend completion listener.
                    removeOnFail: true,
                },
            }),
            sessionQueue.upsertJobScheduler('calcUserStats', { every: ms('1d') }, {
                opts: {
                    removeOnComplete: 2,
                    removeOnFail: true,
                },
            }),
        ]).then(() => sessionQueue.removeStaleJobSchedulers(['archiveExpiredSessions', 'calcUserStats']));
    });
}

/**
 * Setup queue for user jobs (non-regular).
 */
function setupUserJobsQueue() {
    return createQueue('userjobs').then(userJobsQueue => {
        // converter.convertPhotosAll
        userJobsQueue.process('convertPhotosAll', job => convertPhotosAll(job.data));
        // cluster.clusterPhotosAll
        userJobsQueue.process('clusterPhotosAll', job => clusterPhotosAll(job.data));
        // region.calcRegionStats
        userJobsQueue.process('calcRegionStats', job => calcRegionStats(job.data));
    });
}
