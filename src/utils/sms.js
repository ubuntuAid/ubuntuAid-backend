'use strict';

const { maskPhone } = require('./phone');

// Translations were not checked by native speakers.
const CODE_MESSAGES = {
  en: (code) => `Your UbuntuAid code is ${code}. It works for 10 minutes.`,
  fr: (code) => `Votre code UbuntuAid est ${code}. Il est valable 10 minutes.`,
  sw: (code) => `Nambari yako ya UbuntuAid ni ${code}. Inatumika kwa dakika 10.`,
  ar: (code) => `رمز UbuntuAid الخاص بك هو ${code}. صالح لمدة 10 دقائق.`,
};

// Request shape taken from Africa's Talking's own Node SDK. Not yet tried
// against their sandbox.
async function africasTalking(to, message) {
  const { AT_USERNAME: username, AT_API_KEY: apikey, AT_SHORTCODE: from } = process.env;
  if (!username || !apikey) throw new Error("Africa's Talking is not configured");
  const host = username === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
  const response = await fetch(`https://${host}/version1/messaging`, {
    method: 'POST',
    headers: { apikey, Accept: 'application/json' },
    body: new URLSearchParams({ username, to, message, ...(from && { from }) }),
    signal: AbortSignal.timeout(10000),
  });
  // Status only: the response body contains the phone number.
  if (response.status !== 201) throw new Error(`Africa's Talking answered ${response.status}`);
  const body = await response.json();
  if (!body?.SMSMessageData?.Recipients?.length) {
    throw new Error("Africa's Talking accepted no recipient");
  }
}

async function sendCode(phone, code, language) {
  const provider = process.env.SMS_PROVIDER || 'console';
  if (provider === 'africastalking') return africasTalking(phone, CODE_MESSAGES[language](code));
  if (provider !== 'console' || process.env.NODE_ENV === 'production') {
    throw new Error('No SMS provider for this environment');
  }
  // Local development only: straight to the server console, not the log files.
  console.log(`[dev SMS] code for ${maskPhone(phone)}: ${code}`);
}

module.exports = { sendCode };
