/**
 * payment-method controller
 */

import { factories } from '@strapi/strapi'

export default factories.createCoreController('api::payment-method.payment-method', ({ strapi }) => ({
  async find(ctx) {
    const user = ctx.state.user;
    if (!user) {
      return ctx.unauthorized();
    }

    // Only pass through safe query params — never spread the whole ctx.query,
    // since a client-supplied `filters` key would replace (not AND with) the
    // ownership filter below and leak every user's payment methods.
    const { sort, pagination } = ctx.query;

    const entries = await strapi.documents('api::payment-method.payment-method').findMany({
      sort: sort as any,
      pagination: pagination as any,
      filters: {
        users_permissions_user: {
          id: user.id
        }
      },
    });

    return { data: entries, meta: {} };
  },

  async findOne(ctx) {
    const user = ctx.state.user;
    if (!user) {
      return ctx.unauthorized();
    }

    const { id } = ctx.params;
    const entry = await strapi.documents('api::payment-method.payment-method').findOne({
      documentId: id,
      filters: {
        users_permissions_user: {
          id: user.id
        }
      }
    });

    if (!entry) {
      return ctx.notFound();
    }

    return { data: entry };
  },
}));
