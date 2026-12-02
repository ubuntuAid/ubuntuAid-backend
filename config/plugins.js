module.exports = ({ env }) => ({
  'users-permissions': {
    config: {
      jwtManagement: 'refresh',
      sessions: {
        httpOnly: true,
        // The web app does not refresh tokens: people sign in again after an hour.
        accessTokenLifespan: 60 * 60,
      },
    },
  },
  upload: {
    config: {
      // Without Cloudinary credentials (a laptop), files go to public/uploads.
      ...(env('CLOUDINARY_NAME') && {
        provider: 'cloudinary',
        providerOptions: {
          cloud_name: env('CLOUDINARY_NAME'),
          api_key: env('CLOUDINARY_KEY'),
          api_secret: env('CLOUDINARY_SECRET'),
        },
        actionOptions: { upload: {}, uploadStream: {}, delete: {} },
      }),
      security: {
        allowedTypes: ['image/*', 'application/pdf'],
        deniedTypes: ['image/svg+xml'],
      },
    },
  },
});
