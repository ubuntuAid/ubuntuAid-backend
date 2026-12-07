import { Mail, User } from '@strapi/icons';

// Community Strapi has no saved views, so these are filtered links in the menu.
const list = (uid, field, value, sort) =>
  `content-manager/collection-types/${uid}?filters[$and][0][${field}][$eq]=${value}&sort=${sort}:ASC&page=1&pageSize=50`;

const link = (uid, to, label, Icon, id) => ({
  to,
  icon: Icon,
  intlLabel: { id: `ubuntuaid.${id}`, defaultMessage: label },
  // Only people who can act on the list see the link.
  permissions: [{ action: 'plugin::content-manager.explorer.update', subject: uid }],
});

export default {
  register(app) {
    const request = 'api::help-request.help-request';
    const provider = 'api::provider.provider';
    app.addMenuLink(
      link(request, list(request, 'status', 'new', 'createdAt'), 'New requests', Mail, 'new-requests')
    );
    app.addMenuLink(
      link(
        provider,
        list(provider, 'verificationStatus', 'pending', 'registeredAt'),
        'Pending providers',
        User,
        'pending-providers'
      )
    );
  },
};
