/**
 * project-payment router
 */

import { factories } from '@strapi/strapi';

export default factories.createCoreRouter('api::project-payment.project-payment', {
  only: ['find', 'findOne'],
  config: {
    find: {
      policies: ['global::is-owner'],
    },
    findOne: {
      policies: ['global::is-owner'],
    },
  },
});
