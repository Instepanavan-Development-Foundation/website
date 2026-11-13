/**
 * payment-method router
 */

import { factories } from '@strapi/strapi';

export default factories.createCoreRouter('api::payment-method.payment-method', {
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
