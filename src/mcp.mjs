import { join, resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { makeLikeAdmin } from './likeadmin.mjs';
import { marketCredentials } from './credentials.mjs';
import { localEnvironment, root, mediaOrigins } from './runtime.mjs';
import { makeWorkflow } from './workflow.mjs';
import { makeMcpServer } from './mcp-server.mjs';
import { makeRenderJobs } from './render-jobs.mjs';
import { localConfigDir, localJson } from './local-profile.mjs';
import { makeVoiceWorkflow } from './voice-workflow.mjs';

import { makeProduction } from './production.mjs';
import { makeAssets } from './assets.mjs';
import { makePhotoUpload } from './photo-upload.mjs';
import { makeBudget } from './budget.mjs';
import { makeUpdates } from './update.mjs';

localEnvironment();
const workDir = resolve(root, process.env.KOUBO_WORK_DIR || 'projects');
const configDir = localConfigDir();
const personaFile = join(configDir, 'persona.json');
const persona = () => localJson(personaFile);
const apiKey = process.env.LIKEADMIN_API_KEY?.trim() || (await localJson(join(configDir, 'credentials.json'))).apiKey;
const api = makeLikeAdmin({
  site: process.env.LIKEADMIN_URL || undefined,
  key: apiKey,
  loadKey: marketCredentials(),
  mediaOrigins: mediaOrigins(),
});
const budget = makeBudget({ workDir });
const production = makeProduction({ root, workDir, personaFile });
const server = makeMcpServer({
  root, workDir, api, budget, workflow: makeWorkflow({ api, workDir, persona, budget, roleLibrary: production.roles, allowLocalImport: true }),
  renderJobs: makeRenderJobs({ root, workDir }), local: true, personaFile,
  updates: makeUpdates({ profile: configDir }),
  production, photoUpload: makePhotoUpload({ api, production }), assets: makeAssets({ api, workDir, budget }),
  voice: makeVoiceWorkflow({ api, workDir, persona, budget }),
});
await server.connect(new StdioServerTransport());
