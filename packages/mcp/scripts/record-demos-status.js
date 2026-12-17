// record-demos-status.js — the card's status lines, which the recorded demos quote.
// test/demos.test.js checks that ui/src/main.js still says each one.

/** What the card says in its status line (ui/src/main.js), by what just happened. */
export const STATUS = {
    drawn: 'Submit when it shows your answer, or keep talking.',
    revising: 'The assistant is revising this chart.',
    saved: 'Saved. The assistant reads it when you next write or press Submit.',
    sent: 'Sent. You can still change it and submit again.',
    model: 'The assistant changed the chart. Undo takes it back.',
    undid: 'Undid the assistant\'s change.',
};

