'use strict';

// Columns and sort order of the two lists the team works from. The filtered
// "New requests" and "Pending providers" links are in src/admin/app.js.
const VIEWS = {
  'api::help-request.help-request': {
    columns: ['referenceCode', 'createdAt', 'status', 'practiceArea', 'language', 'channel', 'assignedProvider'],
    sortBy: 'createdAt',
    mainField: 'referenceCode',
  },
  'api::provider.provider': {
    columns: ['name', 'verificationStatus', 'registeredAt', 'source', 'type', 'practiceAreas', 'isDemo'],
    sortBy: 'registeredAt',
    mainField: 'name',
  },
};

async function ensureAdminViews(strapi) {
  const service = strapi.plugin('content-manager').service('content-types');
  for (const [uid, view] of Object.entries(VIEWS)) {
    const contentType = service.findContentType(uid);
    const { settings, metadatas, layouts } = await service.findConfiguration(contentType);
    await service.updateConfiguration(contentType, {
      settings: {
        ...settings,
        mainField: view.mainField,
        defaultSortBy: view.sortBy,
        // Oldest first: the longest-waiting person is at the top.
        defaultSortOrder: 'ASC',
        pageSize: 50,
      },
      metadatas,
      layouts: { ...layouts, list: view.columns },
    });
  }
}

module.exports = { ensureAdminViews };
