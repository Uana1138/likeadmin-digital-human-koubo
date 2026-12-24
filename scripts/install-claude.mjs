import { installAgent, reportInstallError } from './install-agent.mjs';

installAgent('claude').catch(reportInstallError);
