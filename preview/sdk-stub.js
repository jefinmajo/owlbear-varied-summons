// Stand-in for @owlbear-rodeo/sdk, used only by preview.html so the popover UI
// can be opened in a plain browser during development.
//
// Run with: npm run dev:ui
// Pick a different monster with: /preview.html?monster=Mage
// Force the variety toggle off with: &variety=off

const params = new URLSearchParams(window.location.search);
const requestedMonster = params.get('monster') || 'Veteran';

const metadataStore = {
  name: requestedMonster,
  source: null,
  size: null,
  variantMode: params.get('mode') || 'random',
  pinnedArt: null,
  // Mirrors the extension default; &variety=off previews the official-only view.
  useVariety: params.get('variety') !== 'off'
};

const changeListeners = [];

// Fill in source/size from the real monster list so the preview matches what
// Owlbear would have stored.
const ready = fetch('/monster-data.json')
  .then(res => res.json())
  .then(json => {
    const entry = json[requestedMonster];
    if (entry) {
      metadataStore.source = entry.source;
      metadataStore.size = entry.size;
    } else {
      metadataStore.source = 'MM';
      metadataStore.size = 'M';
    }
  })
  .catch(() => {
    metadataStore.source = 'MM';
    metadataStore.size = 'M';
  });

const OBR = {
  tool: {
    getMetadata: async () => {
      await ready;
      return { ...metadataStore };
    },
    setMetadata: async (_id, patch) => {
      Object.assign(metadataStore, patch);
      changeListeners.forEach(fn => fn(patch));
    },
  },
  popover: {
    open: async () => { },
    close: async () => { },
    setHeight: async () => { },
    setWidth: async () => { },
  },
  notification: {
    show: message => console.log('[notification]', message),
  },
  player: {
    getRole: async () => 'GM',
  },
  onReady: fn => {
    ready.then(fn);
  },
  __metadata: metadataStore,
};

export default OBR;

// Exposed for the headless e2e harness so it can assert on persisted state.
if (typeof window !== 'undefined') {
  window.__metadata = metadataStore;
}

// The popover never builds items, but the module graph pulls in
// place-monsters.js, so provide a no-op builder for the preview.
export function buildImage() {
  const chain = new Proxy({}, {
    get: () => () => chain,
  });
  return new Proxy({}, {
    get: (_t, prop) => (prop === 'build' ? () => ({}) : () => chain),
  });
}
