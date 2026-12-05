import type { FastifyInstance } from 'fastify';
import { healthRoutes } from './health';
import { authRoutes } from './auth';
import { setupRoutes } from './setup';
import { settingsRoutes } from './settings';
import { fileRoutes } from './files';
import { emailSettingsRoutes } from './email-settings';
import { clientRoutes } from './clients';
import { projectRoutes } from './projects';
import { serviceRoutes } from './services';
import { documentRoutes } from './documents';
import { editorRoutes } from './editor';
import { printRoutes } from './print';
import { paymentRoutes } from './payments';
import { emailRoutes } from './email';
import { recurringRoutes } from './recurring';
import { reportRoutes } from './reports';
import { adminRoutes } from './admin';

export async function registerRoutes(app: FastifyInstance) {
  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(setupRoutes);
  await app.register(settingsRoutes);
  await app.register(fileRoutes);
  await app.register(emailSettingsRoutes);
  await app.register(clientRoutes);
  await app.register(projectRoutes);
  await app.register(serviceRoutes);
  await app.register(documentRoutes);
  await app.register(editorRoutes);
  await app.register(printRoutes);
  await app.register(paymentRoutes);
  await app.register(emailRoutes);
  await app.register(recurringRoutes);
  await app.register(reportRoutes);
  await app.register(adminRoutes);
}
