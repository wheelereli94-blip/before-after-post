// Settings for this tool's extras, all in one place. Same shape in every free BY5 tool.
// - analytics: anonymous usage stats sent to PostHog (see js/track.js). The key below is PostHog's
//   public client-side project key, which is meant to sit in front-end code. Set key to '' to turn
//   stats off everywhere, or change host/key to send them to another PostHog project.
// - ads: an empty, hidden sponsor slot below results. Set enabled: true only once an ad or sponsor
//   card is ready to drop into <aside id="sponsor-slot"> (and update privacy.html and the Play
//   Data safety form first). No ad network code is loaded today.
// - onboarding: the three steps on the "How it works" panel.
// - by5CtaText: the wording of the BY5 note after results (see js/cta.js). BY5 does not include this
//   tool inside its app yet, so do not say "Get this free in BY5" until it does. Keep the same text
//   in index.html (#by5-cta-text) so the page reads right before scripts load. BY5 cannot post to
//   social media for you, so do not claim that either.

export const CONFIG = {
  app: 'before-after-post',
  // BY5 free tries server (by5-tools-api/free-tries). '' = off: people need their own key.
  freeTriesUrl: 'https://by5-free-tries.eli-4c5.workers.dev',
  appName: "Before & After Post Maker",
  version: '1.1.0',
  url: 'https://before-after-post.eli-4c5.workers.dev/',
  analytics: {
    host: 'https://us.i.posthog.com',
    key: 'phc_vw5Kr6upsKuYpKASdLhazjaT5trsWjWCBMFCuCWiPPxC',
  },
  ads: { enabled: false },
  by5CtaText: 'Run a service business? BY5 is free to start: scheduling, quotes, invoices and more.',
  onboarding: {
    steps: [
      "Add a before photo and an after photo.",
      "Pick a layout, size, colors and words, then download or share the picture.",
      "Want captions too? Tap Write captions. You get 5 free AI tries a day.",
    ],
    keyNote: "Optional: add one for more than 5 captions a day.",
    buttonClass: 'secondary',
  },
};
