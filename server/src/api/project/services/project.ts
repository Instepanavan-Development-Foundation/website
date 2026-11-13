/**
 * project service
 */

import { factories } from '@strapi/strapi';

import { getHratFunding } from '../../../helpers/hrat';

export default factories.createCoreService('api::project.project', ({ strapi }) => ({
  async getProjectFunding(projectDocumentId: string) {
    // Get the project to ensure it exists
    const project = await strapi.documents('api::project.project').findFirst({
      filters: { documentId: projectDocumentId },
      fields: ['donationType', 'requiredAmount', 'hratSlug'],
    });

    if (!project) {
      return null;
    }

    // Get current month start/end dates
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    // Query one-time donation logs for this project
    const oneTimePaymentLogs = await strapi.documents('api::payment-log.payment-log').findMany({
      filters: {
        success: true,
        donation: {
          project: {
            documentId: projectDocumentId,
          },
        },
      },
      populate: ['donation'],
    });

    // Query recurring payment logs for this project directly by projectDocumentId
    const recurringPaymentLogs = await strapi.documents('api::payment-log.payment-log').findMany({
      filters: {
        success: true,
        projectDocumentId: projectDocumentId,
      } as any,
    });

    // Calculate current month recurring and all-time totals
    let currentMonthRecurring = { amount: 0, count: 0 };
    let allTimeRecurring = { amount: 0, count: 0 };
    let totalOneTime = { amount: 0, count: 0 };

    // Count one-time payments (all time)
    oneTimePaymentLogs.forEach((log) => {
      totalOneTime.amount += log.amount;
      totalOneTime.count += 1;
    });

    // Count recurring payments (both current month and all-time)
    recurringPaymentLogs.forEach((log) => {
      allTimeRecurring.amount += log.amount;
      allTimeRecurring.count += 1;
      const logDate = new Date(log.createdAt);
      if (logDate >= monthStart && logDate <= monthEnd) {
        currentMonthRecurring.amount += log.amount;
        currentMonthRecurring.count += 1;
      }
    });

    // Donations made through HRAT, on top of the Ameriabank history in payment_logs
    if (project.hratSlug) {
      try {
        const hrat = await getHratFunding(project.hratSlug);
        if (hrat?.isRecurring) {
          allTimeRecurring.amount += hrat.allTime.amount;
          allTimeRecurring.count += hrat.allTime.count;
          currentMonthRecurring.amount += hrat.currentMonth.amount;
          currentMonthRecurring.count += hrat.currentMonth.count;
        } else if (hrat) {
          totalOneTime.amount += hrat.allTime.amount;
          totalOneTime.count += hrat.allTime.count;
        }
      } catch (error) {
        strapi.log.warn(`HRAT funding for project ${projectDocumentId} unavailable: ${error.message}`);
      }
    }

    return {
      donationType: project.donationType,
      requiredAmount: project.requiredAmount || 0,
      currentMonth: {
        month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
        recurring: currentMonthRecurring,
      },
      allTime: {
        oneTime: totalOneTime,
        recurring: allTimeRecurring,
      },
    };
  },
}));
