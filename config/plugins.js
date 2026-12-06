module.exports = ({ env }) => ({
  team: { enabled: true, resolve: './src/plugins/team' },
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
  // Password reset and registration emails. Set SMTP_HOST for any deployed environment;
  // without it Strapi falls back to sendmail, which only works on a laptop.
  ...(env('SMTP_HOST') && {
    email: {
      config: {
        provider: 'nodemailer',
        providerOptions: {
          host: env('SMTP_HOST'),
          port: env.int('SMTP_PORT', 587),
          secure: env.bool('SMTP_SECURE', false), // true for port 465
          auth: { user: env('SMTP_USERNAME'), pass: env('SMTP_PASSWORD') },
        },
        settings: {
          defaultFrom: env('EMAIL_FROM'),
          defaultReplyTo: env('EMAIL_REPLY_TO', env('EMAIL_FROM')),
        },
      },
    },
  }),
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
