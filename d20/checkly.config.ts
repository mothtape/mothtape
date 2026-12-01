import { defineConfig } from 'checkly'
import { Frequency } from 'checkly/constructs'

export default defineConfig({
  projectName: 'Mothtape production',
  logicalId: 'mothtape-production',
  repoUrl: 'https://github.com/mothtape/mothtape',
  checks: {
    activated: true,
    muted: false,
    runtimeId: '2025.04',
    frequency: Frequency.EVERY_10M,
    locations: ['eu-central-1', 'us-east-1'],
    tags: ['mothtape', 'production'],
    checkMatch: '**/__checks__/**/*.check.ts',
  },
  cli: {
    runLocation: 'eu-central-1',
  },
})
