import { installAgent, reportInstallError } from './install-agent.mjs';

installAgent('codex').catch(reportInstallError);
