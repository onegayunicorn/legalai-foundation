const APP_FILES = [
  'index.html',
  'styles.css',
  'responsive.css',
  'account.css',
  'main.js',
  'miniapp.i18n.json',
  'js/account.js',
  'js/store.js',
  'js/github.js',
  'js/voice.js',
  'locales/en.json',
  'manifest.webmanifest',
  'service-worker.js',
  'assets/icon.svg',
];

const API = 'https://api.github.com';

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function branchPath(branch) {
  return String(branch).split('/').map(encodeURIComponent).join('/');
}

export class GitHubClient {
  constructor(token, owner, repo) {
    this.token = String(token || '').trim();
    this.owner = String(owner || '').trim();
    this.repo = String(repo || '').trim();
    this.profile = null;
  }

  get fullName() {
    return `${this.owner}/${this.repo}`;
  }

  async request(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
    let body = {};
    try { body = await response.json(); } catch (error) { body = {}; }
    if (!response.ok) {
      const reason = body.message || `GitHub returned ${response.status}`;
      if (response.status === 401) throw new Error('GitHub rejected this token. Check it and try again.');
      if (response.status === 403) throw new Error('GitHub denied this action. Check token permissions and repository access.');
      if (response.status === 404) throw new Error('Repository or branch not found, or the token cannot access it.');
      throw new Error(reason);
    }
    return body;
  }

  async connect() {
    if (!this.token || !this.owner || !this.repo) throw new Error('Enter a token and repository name first.');
    this.profile = await this.request('/user');
    const repository = await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`);
    return { profile: this.profile, repository };
  }

  async readAppFiles() {
    const records = [];
    for (const path of APP_FILES) {
      let response;
      try {
        response = await fetch(new URL(path, document.baseURI), { cache: 'no-store' });
      } catch (error) {
        throw new Error(`Could not read ${path} from this app. Open the published app before pushing.`);
      }
      if (!response.ok) throw new Error(`Could not read ${path} (${response.status}). Publish all app files before using this action.`);
      records.push({ path, content: await response.text() });
    }
    return records;
  }

  async pushApp(commitMessage = 'Update legal aid workspace app') {
    const repository = await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`);
    const branch = repository.default_branch || 'main';
    const ref = await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/ref/heads/${branchPath(branch)}`);
    const parentCommit = await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/commits/${ref.object.sha}`);
    const files = await this.readAppFiles();
    const entries = [];
    for (const file of files) {
      const blob = await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/blobs`, {
        method: 'POST', body: JSON.stringify({ content: encodeBase64(file.content), encoding: 'base64' }),
      });
      entries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const tree = await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/trees`, {
      method: 'POST', body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree: entries }),
    });
    const commit = await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/commits`, {
      method: 'POST', body: JSON.stringify({ message: commitMessage, tree: tree.sha, parents: [ref.object.sha] }),
    });
    await this.request(`/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/refs/heads/${branchPath(branch)}`, {
      method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }),
    });
    return { branch, sha: commit.sha, count: files.length, url: `https://github.com/${this.fullName}/commit/${commit.sha}` };
  }

  async publishPages() {
    const repositoryPath = `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`;
    const repository = await this.request(repositoryPath);
    const branch = repository.default_branch || 'main';
    let pages;
    try {
      pages = await this.request(`${repositoryPath}/pages`);
      pages = await this.request(`${repositoryPath}/pages`, {
        method: 'PUT', body: JSON.stringify({ build_type: 'legacy', source: { branch, path: '/' } }),
      });
    } catch (error) {
      if (!/404|not found/i.test(error.message)) throw error;
      pages = await this.request(`${repositoryPath}/pages`, {
        method: 'POST', body: JSON.stringify({ source: { branch, path: '/' } }),
      });
    }
    const canonical = pages.html_url || `https://${this.owner}.github.io/${this.repo}/`;
    return { url: canonical, status: pages.status || 'building', branch };
  }
}
