'use strict';

// Translations were not checked by native speakers.

const practiceAreas = {
  'immigration-asylum': { en: 'Immigration and asylum', fr: 'Immigration et asile', sw: 'Uhamiaji na hifadhi', ar: 'الهجرة واللجوء' },
  documentation: { en: 'Documents and registration', fr: 'Documents et enregistrement', sw: 'Nyaraka na usajili', ar: 'الوثائق والتسجيل' },
  employment: { en: 'Work and employment', fr: 'Travail et emploi', sw: 'Kazi na ajira', ar: 'العمل والتوظيف' },
  housing: { en: 'Housing', fr: 'Logement', sw: 'Makazi', ar: 'السكن' },
  'family-children': { en: 'Family and children', fr: 'Famille et enfants', sw: 'Familia na watoto', ar: 'الأسرة والأطفال' },
  gbv: { en: 'Gender-based violence', fr: 'Violences basées sur le genre', sw: 'Ukatili wa kijinsia', ar: 'العنف القائم على النوع الاجتماعي' },
  detention: { en: 'Arrest and detention', fr: 'Arrestation et détention', sw: 'Kukamatwa na kuzuiliwa', ar: 'التوقيف والاحتجاز' },
};

// Slugs the v4 migration used to create, and what replaced them.
const legacyAreas = { immigration: 'immigration-asylum', children: 'family-children' };

const guides = [
  {
    slug: 'sample-asylum-registration',
    area: 'immigration-asylum',
    titles: { en: 'Registering as an asylum seeker', fr: "S'enregistrer comme demandeur d'asile", sw: 'Kujisajili kama mwomba hifadhi', ar: 'التسجيل كطالب لجوء' },
  },
  {
    slug: 'sample-replacing-documents',
    area: 'documentation',
    titles: { en: 'Replacing a lost document', fr: 'Remplacer un document perdu', sw: 'Kupata tena hati iliyopotea', ar: 'استبدال وثيقة مفقودة' },
  },
  {
    slug: 'sample-problems-at-work',
    area: 'employment',
    titles: { en: 'Problems at work', fr: 'Problèmes au travail', sw: 'Matatizo kazini', ar: 'مشاكل في العمل' },
  },
];

const draft = {
  en: { label: 'DRAFT - needs legal review', body: 'Sample guide for testing. It contains no legal advice.' },
  fr: { label: 'BROUILLON - à faire relire par un juriste', body: "Guide d'exemple pour les tests. Il ne contient aucun conseil juridique." },
  sw: { label: 'RASIMU - inahitaji ukaguzi wa kisheria', body: 'Mwongozo wa mfano kwa majaribio. Hauna ushauri wa kisheria.' },
  ar: { label: 'مسودة - تحتاج إلى مراجعة قانونية', body: 'دليل تجريبي للاختبار. لا يحتوي على أي مشورة قانونية.' },
};

function guideText(locale, title) {
  const { label, body } = draft[locale];
  return {
    title: `[${label}] ${title}`,
    summary: body,
    body: [{ type: 'paragraph', children: [{ type: 'text', text: body }] }],
    smsText: `${label}. ${body}`.slice(0, 160),
  };
}

module.exports = { practiceAreas, legacyAreas, guides, guideText };
