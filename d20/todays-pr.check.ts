import { ApiCheck, AssertionBuilder, Frequency, RetryStrategyBuilder } from 'checkly/constructs'
import { maintainerEmail } from './alerts'

// The one capability every player needs: today's pull request is served, complete,
// and without its answer. A homepage 200 would stay green if any of these broke.
new ApiCheck('todays-pr-served-without-answer', {
  name: "Today's PR is served, complete and without its answer",
  frequency: Frequency.EVERY_10M,
  alertChannels: [maintainerEmail],
  degradedResponseTime: 2000,
  maxResponseTime: 6000,
  retryStrategy: RetryStrategyBuilder.fixedStrategy({ baseBackoffSeconds: 30, maxRetries: 1, sameRegion: false }),
  request: {
    method: 'GET',
    url: 'https://mothtape.vercel.app/api/puzzles/today',
    followRedirects: true,
    assertions: [
      AssertionBuilder.statusCode().equals(200),
      AssertionBuilder.headers('content-type').contains('application/json'),
      // a dated puzzle with a three-digit id
      AssertionBuilder.jsonBody('$.puzzle.id').notEmpty(),
      AssertionBuilder.jsonBody('$.puzzle.date').notEmpty(),
      // the ticket a player reviews against: a title and at least one acceptance criterion
      AssertionBuilder.jsonBody('$.puzzle.ticket.title').notEmpty(),
      AssertionBuilder.jsonBody('$.puzzle.ticket.acceptance[0]').notEmpty(),
      // the house rules and a parsed diff with at least one changed file
      AssertionBuilder.jsonBody('$.puzzle.rules[0]').notEmpty(),
      AssertionBuilder.jsonBody('$.puzzle.diff[0].path').notEmpty(),
      // the answer key never leaves the server (house rule: no spoilers)
      AssertionBuilder.textBody().notContains('"answer"'),
      AssertionBuilder.textBody().notContains('"explanation"'),
    ],
  },
})
