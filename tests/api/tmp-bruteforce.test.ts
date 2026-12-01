// Leftover from the Review Resolver run on PR #1: the agent used this file to prove a Qodo
// finding and had no permission to delete it afterwards. It holds no assertions. Safe to delete.
//
// Both findings on PR #1 were triaged needs-human (see the Review Resolver comment on the PR):
// - b6cd4d6f: POST /api/guess does not enforce MAX_ATTEMPTS, so the answer can be brute-forced.
// - cecbc5ea: the board promises "The answer unlocks tomorrow" but nothing unlocks a missed answer.
import { it } from "vitest";

it.todo("decide how the server limits guesses per player (Qodo b6cd4d6f)");
it.todo("decide how and where a missed answer unlocks (Qodo cecbc5ea)");
