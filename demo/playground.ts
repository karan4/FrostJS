import { installFetch, show, type Glass, type Options, type Theme } from '../src';

for (const preview of document.querySelectorAll<HTMLElement>('[data-glass]')) {
  show(preview, { glass: preview.dataset.glass as Glass, size: 'small' });
}

for (const preview of document.querySelectorAll<HTMLElement>('[data-theme]')) {
  show(preview, { theme: preview.dataset.theme as Theme, size: 'small' });
}

let activeGlass: Glass = 'frost';
const glassCards = document.querySelectorAll<HTMLButtonElement>('[data-glass-pick]');
for (const card of glassCards) {
  card.addEventListener('click', () => {
    activeGlass = card.dataset.glassPick as Glass;
    for (const item of glassCards) {
      const selected = item === card;
      item.classList.toggle('active', selected);
      item.setAttribute('aria-pressed', String(selected));
    }
  });
}

const transport = {
  async fetch(input: RequestInfo | URL, _init?: RequestInit): Promise<Response> {
    const route = String(input);
    await new Promise((resolve) => setTimeout(resolve, route === '/quick' ? 850 : 2500));
    if (route === '/error') throw new TypeError('Simulated network error');
    return new Response('ok');
  },
};
installFetch(transport);

const recent: string[] = [];
function log(message: string): void {
  recent.push(message);
  const items = recent.slice(-4).map((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  });
  document.querySelector('#activity')!.replaceChildren(...items);
}

async function request(route: string, title: string, target: string, options: Options) {
  log(title + ' started');
  try {
    await transport.fetch(route, { frost: { target, glass: activeGlass, ...options } });
    log(title + ' finished');
  } catch (error) {
    log(error instanceof Error ? error.message + ' — mask released' : 'Request failed');
  }
}

const actions: Record<string, () => void> = {
  parallel() {
    void request('/quick', 'Request A', '#results', { theme: 'dots', text: 'Waiting for both requests…' });
    void request('/slow', 'Request B', '#results', {});
  },
  single() {
    void request('/slow', 'Section request', '#results', { theme: 'skeleton', text: 'Fetching results…' });
  },
  page() {
    void request('/slow', 'Full-page request', 'body', { text: 'Refreshing the page…' });
  },
  error() {
    void request('/error', 'Failing request', '#results', { theme: 'material-linear', text: 'Connecting…' });
  },
  custom() {
    void request('/slow', 'Custom mask request', '#results', {
      label: 'Building report',
      render: () => '<strong class="custom-status">✦ &nbsp; Building your report</strong>',
    });
  },
  scroll() {
    void request('/slow', 'Off-screen request', '#scroll-target', {
      theme: 'pulse', text: 'Loading this section…', scrollIntoView: true,
    });
  },
};

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  button.addEventListener('click', actions[button.dataset.action!]);
}
