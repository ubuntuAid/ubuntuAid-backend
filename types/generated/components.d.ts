import type { Schema, Struct } from '@strapi/strapi';

export interface HelpStatusChange extends Struct.ComponentSchema {
  collectionName: 'components_help_status_change';
  info: {
    displayName: 'Status Change';
  };
  attributes: {
    changedAt: Schema.Attribute.DateTime & Schema.Attribute.Required;
    note: Schema.Attribute.Text & Schema.Attribute.Private;
    status: Schema.Attribute.Enumeration<
      [
        'new',
        'triaged',
        'assigned',
        'in_progress',
        'referred',
        'closed',
        'rejected-as-abuse',
      ]
    > &
      Schema.Attribute.Required;
  };
}

export interface ProfileAssociation extends Struct.ComponentSchema {
  collectionName: 'components_profile_association';
  info: {
    displayName: 'Association';
  };
  attributes: {
    organisation: Schema.Attribute.String;
    period: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ProfileEducation extends Struct.ComponentSchema {
  collectionName: 'components_profile_education';
  info: {
    displayName: 'Education';
  };
  attributes: {
    organisation: Schema.Attribute.String;
    period: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ProfileEngagement extends Struct.ComponentSchema {
  collectionName: 'components_profile_engagement';
  info: {
    displayName: 'Engagement';
  };
  attributes: {
    organisation: Schema.Attribute.String;
    period: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ProfileExperience extends Struct.ComponentSchema {
  collectionName: 'components_profile_experience';
  info: {
    displayName: 'Experience';
  };
  attributes: {
    organisation: Schema.Attribute.String;
    period: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ProfileHonour extends Struct.ComponentSchema {
  collectionName: 'components_profile_honour';
  info: {
    displayName: 'Honour';
  };
  attributes: {
    organisation: Schema.Attribute.String;
    period: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ProfilePublication extends Struct.ComponentSchema {
  collectionName: 'components_profile_publication';
  info: {
    displayName: 'Publication';
  };
  attributes: {
    organisation: Schema.Attribute.String;
    period: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SharedLocation extends Struct.ComponentSchema {
  collectionName: 'components_shared_location';
  info: {
    displayName: 'Location';
  };
  attributes: {
    country: Schema.Attribute.Enumeration<['UG', 'KE']> &
      Schema.Attribute.DefaultTo<'UG'>;
    district: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

declare module '@strapi/strapi' {
  export namespace Public {
    export interface ComponentSchemas {
      'help.status-change': HelpStatusChange;
      'profile.association': ProfileAssociation;
      'profile.education': ProfileEducation;
      'profile.engagement': ProfileEngagement;
      'profile.experience': ProfileExperience;
      'profile.honour': ProfileHonour;
      'profile.publication': ProfilePublication;
      'shared.location': SharedLocation;
    }
  }
}
