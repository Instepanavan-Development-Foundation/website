export default {
  routes: [
    {
      method: 'GET',
      path: '/projects/:documentId/funding',
      handler: 'project.getProjectFunding',
      config: {
        auth: false,
      },
    },
  ],
};
