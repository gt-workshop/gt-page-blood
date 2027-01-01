// Comments beside a Google document: reading, writing, answering, resolving and what can go wrong with them.
import { few } from '../documents.mjs';
import {
  AT,
  begin,
  chip,
  comment,
  file,
  json,
  line,
  refusal,
  run,
  tab,
} from '../google.mjs';

export const covers = [
  'workspace/GoogleComments.tsx',
  'workspace/useGoogleDocs.ts',
  'library/googleThreads.ts',
  'library/googleRange.ts',
  'editor/linked.ts',
  'editor/page.css',
];

const about = (text, ...comments) => run(text, {}, { comments });
const lines = [
  line('Rivers', { style: 'HEADING_1' }),
  line(['The river was ', about('high in March', 'high'), '.']),
  line([
    'The ',
    about('boats', 'boats'),
    about(' stayed', 'boats', 'stayed'),
    about(' in', 'stayed'),
    '.',
  ]),
  line(['Nobody went out ', about('for a week', 'week'), '.']),
];
const threads = [
  comment('high', 'Ada Park', 'How high was it?', {
    quote: 'high in March',
    minutes: 3000,
    replies: [
      comment('high-1', 'Sam Lee', 'About two meters.', { minutes: 2900 }),
      comment('high-2', 'Me', 'I’ll add that.', { minutes: 100, mine: true }),
    ],
  }),
  comment('boats', 'Me', 'All of them?\nEven the ferry?', {
    quote: 'boats stayed',
    mine: true,
    minutes: 50,
  }),
  comment('stayed', '', 'A better word, perhaps.', { quote: 'stayed in' }),
  comment('file', 'Ada Park', 'I like this one.', { minutes: 20 }),
  comment('gone', 'Ada Park', 'Is this still true?', {
    quote: 'a sentence that somebody took away',
  }),
  comment('week', 'Ada Park', 'Or for ten days?', {
    quote: 'for a week',
    resolved: true,
    replies: [comment('week-1', 'Sam Lee', 'A week.')],
  }),
];
const rivers = file('river', 'Rivers', lines, { comments: threads });
const quiet = file('river', 'Rivers', [
  line('Rivers', { style: 'HEADING_1' }),
  line('The river was high in March.'),
  line('The boats stayed in.'),
]);
/** More lines than fit into the window. Some of them only just fit into one line of the page. */
const miles = Array.from({ length: 40 }, (_, i) =>
  line(`Mile ${i + 1} is ${'very '.repeat(i % 20)}long.`)
);
const scene = begin([rivers], { documents: few() });
const calm = { files: [quiet] };

const COMMENTS = /\/comments\?/;
const inBar = { in: ['banner'] };
const inPanel = { in: ['complementary', 'Comments'] };
const inText = { within: '.ProseMirror' };
const open = ({ click }) => click('button', 'Comments', inBar);
const press = (person, name, options) =>
  person.click('button', name, { ...inPanel, ...options });
/** Begins a comment on words of the text. */
async function begins(person, words = 'boats') {
  await person.select(words);
  await person.click('button', 'Add comment', inBar);
}

export const scenes = [
  scene('comments', async (person) => {
    await person.capture('the number of them');
    await open(person);
    await person.capture('open');
    await press(person, 'Show resolved comments (1)');
    await person.capture('with the one that is resolved');
    await press(person, 'Hide resolved comments (1)');
    await press(person, 'Close comments');
    await person.capture('closed');
  }),
  scene(
    'comments in the dark',
    async (person) => {
      await open(person);
      await press(person, 'Show resolved comments (1)');
      await person.capture();
    },
    { theme: 'dark' }
  ),
  scene(
    'comments on a phone',
    async (person) => {
      await person.tap('button', 'Comments', inBar);
      await person.capture('open');
      await person.tap('button', 'high in March', inPanel);
      await person.capture('the text that is meant');
      await person.tap('button', 'Comments', inBar);
      await person.tap('button', 'Reply', { ...inPanel, nth: 0 });
      await person.type('Two meters.');
      await person.capture('an answer');
    },
    { phone: true }
  ),
  scene(
    'comments in a narrow window',
    async (person) => {
      await open(person);
      await person.capture('open');
      await press(person, 'boats stayed');
      await person.capture('closes for the text');
    },
    { size: [880, 700] }
  ),
  scene(
    'no comments',
    async (person) => {
      await open(person);
      await person.capture();
    },
    calm
  ),
  scene(
    'comments are loading',
    async (person) => {
      await open(person);
      await person.capture('loading');
      await person.release(COMMENTS);
      await person.capture('here');
    },
    { holds: [COMMENTS] }
  ),
  scene('comments cannot be read', async (person) => {
    person.answer(COMMENTS, refusal(500));
    await open(person);
    await person.capture('the ones from before, and a message');
    await press(person, 'Try again');
    await person.capture('still not');
    person.answer(COMMENTS);
    await press(person, 'Try again');
    await person.capture('again');
  }),
  scene('comments may not be read', async (person) => {
    person.answer(COMMENTS, refusal(403));
    await open(person);
    await person.capture();
  }),
  scene('the questions for comments are limited', async (person) => {
    person.answer(COMMENTS, refusal(429));
    await open(person);
    await person.capture('says so');
    person.answer(COMMENTS);
    await person.wait(8000);
    await person.capture('it waits for a minute');
  }),
  scene(
    'comments that may only be read',
    async (person) => {
      await open(person);
      await person.capture('open');
      await person.select('river');
      await person.capture('no button for a selection');
      await person.press('Alt+Mod+m');
      await person.capture('nor with the keyboard');
    },
    { files: [{ ...rivers, can: { ...rivers.can, comment: false } }] }
  ),
  scene(
    'comments in a document that may only be read',
    async (person) => {
      await open(person);
      await press(person, 'high in March');
      await person.capture('a place in the text');
      await person.select('Nobody');
      await press(person, 'Add comment');
      await person.capture('on a selection');
      await person.type('Who would?');
      await person.press('Mod+Enter');
      await person.capture('written');
    },
    { files: [{ ...rivers, can: { ...rivers.can, edit: false } }] }
  ),
  scene(
    'with the keyboard in a document that may only be read',
    async (person) => {
      await person.select('high');
      await person.press('Alt+Shift+ArrowRight', { times: 2 });
      await person.capture('more is selected');
      await person.press('Alt+Mod+m');
      await person.capture('a comment on that');
      await person.type('When?');
      await person.press('Mod+Enter');
      await person.capture('written');
    },
    { files: [{ ...rivers, can: { ...rivers.can, edit: false } }] }
  ),
  scene('from the text to a comment', async (person) => {
    await person.clickText('high in', inText);
    await person.capture('the first');
    await person.clickText('boats', inText);
    await person.capture('another');
    await person.clickText('stayed', inText);
    await person.capture('where two overlap');
    await person.clickText('a week', inText);
    await person.capture('a resolved one is not marked');
  }),
  scene('from a comment to the text', async (person) => {
    await open(person);
    await press(person, 'high in March');
    await person.capture('marked');
    await press(person, 'stayed in');
    await person.capture('another');
    await press(person, 'Show resolved comments (1)');
    await person.capture('a resolved one has no place');
  }),
  scene(
    'from a comment without a quotation to its place',
    async (person) => {
      await open(person);
      await person.capture('its button has a name');
      await press(person, 'Go to highlighted text');
      await person.capture('there');
    },
    {
      files: [
        file('river', 'Rivers', lines, {
          comments: [comment('boats', 'Ada Park', 'All of them?')],
        }),
      ],
    }
  ),
  scene(
    'from the text far down to a comment',
    async (person) => {
      // This opens the panel, which leaves the text less room. Lines end somewhere else then.
      await person.clickText('the bridge', inText);
      await person.capture('it stays in sight');
    },
    {
      files: [
        file(
          'river',
          'Rivers',
          [
            ...miles,
            line(['After these comes ', about('the bridge', 'bridge'), '.']),
            ...miles,
          ],
          {
            comments: [
              comment('bridge', 'Ada Park', 'Is it old?', {
                quote: 'the bridge',
              }),
            ],
          }
        ),
      ],
    }
  ),
  scene(
    'from a comment to a place far away',
    async (person) => {
      await open(person);
      await press(person, 'the sea');
      await person.capture('there');
      await press(person, 'the spring');
      await person.capture('and back');
    },
    {
      files: [
        file(
          'river',
          'Rivers',
          [
            line(['It begins at ', about('the spring', 'spring'), '.']),
            ...Array.from({ length: 50 }, (_, i) => line(`Mile ${i + 1}.`)),
            line(['It ends in ', about('the sea', 'sea'), '.']),
          ],
          {
            comments: [
              comment('spring', 'Ada Park', 'Where is it?', {
                quote: 'the spring',
              }),
              comment('sea', 'Ada Park', 'Which one?', { quote: 'the sea' }),
            ],
          }
        ),
      ],
    }
  ),
  scene(
    'comments in two tabs',
    async (person) => {
      await open(person);
      await person.capture('of both');
      await press(person, 'calm');
      await person.capture('opens the other tab');
      await person.click('button', 'The river');
      await person.capture('and back');
    },
    {
      files: [
        file(
          'river',
          'Rivers',
          [
            tab('t.1', 'The river', [
              line(['The river was ', about('high', 'high'), '.']),
            ]),
            tab('t.2', 'The sea', [
              line(['The sea was ', about('calm', 'calm'), '.']),
            ]),
          ],
          {
            comments: [
              comment('high', 'Ada Park', 'How high?', { quote: 'high' }),
              comment('calm', 'Ada Park', 'All day?', { quote: 'calm' }),
            ],
          }
        ),
      ],
    }
  ),
  scene(
    'more comments than fit',
    async (person) => {
      await open(person);
      await person.capture('the first');
      await person.hover('button', 'Close comments', inPanel);
      await press(person, 'Reply', { nth: 11 });
      await person.capture('the last');
      await person.clickText('the river', inText);
      await person.capture('the one that is clicked');
    },
    {
      files: [
        file(
          'river',
          'Rivers',
          [line(['It was ', about('the river', 'c0'), ' of the year.'])],
          {
            comments: Array.from({ length: 12 }, (_, i) =>
              comment(
                `c${i}`,
                i % 2 ? 'Ada Park' : 'Sam Lee',
                `This is number ${i + 1}. `.repeat(i % 3 ? 2 : 9).trim(),
                { quote: i ? undefined : 'the river', minutes: 60 * i }
              )
            ),
          }
        ),
      ],
    }
  ),
  scene(
    'long words in comments',
    async (person) => {
      await open(person);
      await person.capture();
    },
    {
      files: [
        file('river', 'Rivers', [line('The river.')], {
          comments: [
            comment(
              'c1',
              'Somebody with a very long name that does not fit in one line',
              `https://example.com/${'a-long-address/'.repeat(12)}`,
              { quote: 'Donaudampfschifffahrtsgesellschaft'.repeat(4) }
            ),
            comment('c2', 'Ada Park', '<b>Not bold</b> & **not** either', {
              quote: '<i>plain</i>',
            }),
          ],
        }),
      ],
    }
  ),
  scene(
    'a comment on a selection',
    async (person) => {
      await person.select('boats stayed');
      await person.capture('a button for it');
      await person.click('button', 'Add comment', inBar);
      await person.capture('its words are quoted');
      await person.type('All of them?');
      await person.capture('written');
      await press(person, 'Comment');
      await person.wait(1000);
      await person.capture('posted');
    },
    calm
  ),
  scene(
    'a comment with the keyboard',
    async (person) => {
      await person.select('boats');
      await person.press('Alt+Mod+m');
      await person.type('All of them?');
      await person.press('Enter');
      await person.type('Even the ferry?');
      await person.press('Mod+Enter');
      await person.wait(1000);
      await person.capture('posted');
      await person.press('Alt+Mod+m');
      await person.capture('only works in the text');
      await person.clickText('high in');
      await person.press('Alt+Mod+m');
      await person.capture('one more');
      await person.press('Escape');
      await person.capture('given up');
    },
    calm
  ),
  scene(
    'a comment on the whole file',
    async (person) => {
      await open(person);
      await press(person, 'Add comment');
      await person.capture('begun');
      await person.type('I like it.');
      await press(person, 'Comment');
      await person.wait(1000);
      await person.capture('posted');
    },
    calm
  ),
  scene(
    'a comment on two lines',
    async (person) => {
      await begins(person, 'high in March');
      await press(person, 'Cancel');
      await person.capture('given up');
      await person.select('high in', 'boats');
      await person.press('Alt+Mod+m');
      await person.type('Both');
      await person.capture('quoted');
      await person.press('Mod+Enter');
      await person.wait(1000);
      await person.capture('posted');
    },
    calm
  ),
  scene(
    'a comment on words that were just written',
    async (person) => {
      await person.hold(AT.docs);
      await person.clickText('stayed in.', { side: 'end' });
      await person.type(' All of them.');
      await begins(person, 'All of');
      await person.capture('it can only be quoted');
      await person.type('Who counted?');
      await person.release(AT.docs);
      await person.press('Mod+Enter');
      await person.wait(1000);
      await person.capture('posted');
    },
    calm
  ),
  scene(
    'a comment on something that is not text',
    async (person) => {
      await person.select('With a', 'of it');
      await person.press('Alt+Mod+m');
      await person.type('Which one?');
      await person.capture('quoted');
      await person.press('Mod+Enter');
      await person.wait(1000);
      await person.capture('posted');
    },
    {
      files: [
        file('river', 'Rivers', [
          line(['With a map ', chip('richLink', {}), ' of it.']),
        ]),
      ],
    }
  ),
  scene(
    'the document changes while a comment is written',
    async (person) => {
      await begins(person);
      await person.type('All of them?');
      person.google.insert('river', 'very ', 'high');
      await person.wait(1000);
      await person.capture('the message');
      await press(person, 'Use a file comment');
      await person.capture('quoted');
      await press(person, 'Comment');
      await person.wait(1000);
      await person.capture('posted');
    },
    calm
  ),
  scene(
    'a comment that is too long',
    async (person) => {
      await begins(person);
      await person.find('textbox', 'Write a comment…').fill('ä'.repeat(1024));
      await person.capture('just short enough');
      await person.press('End');
      await person.type('!');
      await person.capture('too long');
    },
    calm
  ),
  scene(
    'a comment without text',
    async (person) => {
      await begins(person);
      await person.type('  \n ');
      await person.capture('cannot be posted');
      await person.press('Mod+Enter');
      await person.capture('nor with the keyboard');
    },
    calm
  ),
  scene(
    'a comment is on its way',
    async (person) => {
      await person.hold(AT.docs);
      await begins(person);
      await person.type('All of them?');
      await person.press('Mod+Enter');
      await person.capture('posting');
      await person.press('Escape');
      await person.capture('cannot be given up');
      await person.release(AT.docs);
      await person.wait(1000);
      await person.capture('posted');
    },
    {
      ...calm,
      native: {
        differs:
          'Chrome shows a cursor in a field that can only be read since version 159, and Electron doesn’t',
      },
    }
  ),
  scene(
    'a comment cannot be posted',
    async (person) => {
      await begins(person);
      await person.type('All of them?');
      person.answer(/batchUpdate/, refusal(500));
      await person.press('Mod+Enter');
      await person.capture('the message');
      person.answer(/batchUpdate/);
      await press(person, 'Comment');
      await person.wait(1000);
      await person.capture('posted');
    },
    calm
  ),
  scene(
    'Google posts a comment without its place',
    async (person) => {
      await begins(person);
      await person.type('All of them?');
      person.answer(/batchUpdate/, json({ replies: [{}] }));
      await person.press('Mod+Enter');
      await person.capture();
    },
    calm
  ),
  scene('an answer', async (person) => {
    await open(person);
    await press(person, 'Reply', { nth: 0 });
    await person.capture('begun');
    await person.type('Two meters.');
    await press(person, 'Reply');
    await person.wait(1000);
    await person.capture('posted');
    await press(person, 'Reply', { nth: 1 });
    await person.type('Yes.');
    await person.press('Escape');
    await person.capture('another is given up');
  }),
  scene('an answer cannot be posted', async (person) => {
    await open(person);
    await press(person, 'Reply', { nth: 0 });
    await person.type('Two meters.');
    person.answer(/\/replies\?/, { down: true });
    await press(person, 'Reply');
    await person.capture();
  }),
  scene('a comment is edited', async (person) => {
    await open(person);
    await press(person, 'Edit', { nth: 1 });
    await person.capture('its text');
    await person.press('Mod+a');
    await person.type('Every one?');
    await press(person, 'Save');
    await person.wait(1000);
    await person.capture('saved');
  }),
  scene('an answer is edited', async (person) => {
    await open(person);
    await press(person, 'Edit', { nth: 0 });
    await person.press('Mod+ArrowDown');
    await person.type(' Soon.');
    await person.capture('its text');
    await person.press('Mod+Enter');
    await person.wait(1000);
    await person.capture('saved');
  }),
  scene('a comment is deleted', async (person) => {
    await open(person);
    await press(person, 'Delete', { nth: 1 });
    await person.capture('asks first');
    await press(person, 'Cancel');
    await person.capture('kept');
    await press(person, 'Delete', { nth: 1 });
    await press(person, 'Delete', { nth: 1 });
    await person.wait(1000);
    await person.capture('gone');
  }),
  scene('an answer is deleted', async (person) => {
    await open(person);
    await press(person, 'Delete', { nth: 0 });
    await person.capture('asks first');
    await press(person, 'Delete', { nth: 0 });
    await person.wait(1000);
    await person.capture('gone');
  }),
  scene('deleting fails', async (person) => {
    await open(person);
    await press(person, 'Delete', { nth: 1 });
    person.answer(/\/comments\/boats/, refusal(403));
    await press(person, 'Delete', { nth: 1 });
    await person.capture();
  }),
  scene('a comment is resolved', async (person) => {
    await open(person);
    await press(person, 'Resolve', { nth: 0 });
    await person.wait(1000);
    await person.capture('resolved');
    await press(person, 'Show resolved comments (2)');
    await person.capture('with the earlier one');
    await press(person, 'Reopen', { nth: 0 });
    await person.wait(1000);
    await person.capture('open again');
  }),
  scene(
    'the last comment is resolved',
    async (person) => {
      await open(person);
      await press(person, 'Resolve');
      await person.wait(1000);
      await person.capture();
    },
    {
      files: [{ ...rivers, comments: threads.slice(0, 1) }],
    }
  ),
  scene('others write comments', async (person) => {
    const { google } = person;
    google.comment('river', comment('new', 'Ada Park', 'Good morning.'));
    await person.wait(2000);
    await person.capture('one more in the number');
    await open(person);
    google.comment(
      'river',
      comment('file', 'Ada Park', 'I like this one.', {
        minutes: 20,
        replies: [comment('file-1', 'Sam Lee', 'So do I.', { minutes: 0 })],
      })
    );
    await person.wait(1000);
    await person.capture('an answer, while it is open');
  }),
  scene('a thread is deleted while it is answered', async (person) => {
    await open(person);
    await press(person, 'Reply', { nth: 0 });
    await person.type('Two meters.');
    const [found] = person.google.files;
    found.comments = found.comments.filter(({ id }) => id !== 'high');
    await person.wait(1000);
    await person.capture('the message');
    await press(person, 'Cancel');
    await person.capture('given up');
  }),
  scene('a thread is resolved while it is answered', async (person) => {
    await open(person);
    await press(person, 'Reply', { nth: 0 });
    await person.type('Two meters.');
    person.google.comment('river', { ...threads[0], resolved: true });
    await person.wait(1000);
    await person.capture();
  }),
  scene('a comment waits while the panel is closed', async (person) => {
    await open(person);
    await press(person, 'Reply', { nth: 1 });
    await person.type('Yes, all.');
    await press(person, 'Close comments');
    await person.select('Nobody');
    await person.capture('no button for another');
    await open(person);
    await person.capture('still there');
  }),
  scene('leaving with a comment that is not posted', async (person) => {
    await open(person);
    await press(person, 'Reply', { nth: 0 });
    await person.type('Two meters.');
    await press(person, 'Close comments');
    await person.click('button', 'Groceries · GT Page document');
    await person.capture('not yet');
    await press(person, 'Cancel');
    await person.capture('given up');
    await person.click('button', 'Groceries · GT Page document');
    await person.capture('left');
  }),
  scene(
    'closing the document with a comment that is not posted',
    async (person) => {
      await open(person);
      await press(person, 'Reply', { nth: 0 });
      await person.type('Two meters.');
      await person.click('button', 'Rivers', inBar);
      await person.capture('its menu');
      await person.click('button', 'Close', inBar);
      await person.capture('not yet');
    }
  ),
  scene('comments or suggestions', async (person) => {
    await open(person);
    await person.click('button', 'Toggle writing suggestions');
    await person.capture('suggestions instead');
    await open(person);
    await person.click('button', /^Readability/, inBar);
    await person.capture('the analysis above them');
  }),
  scene('the session ends while a comment is written', async (person) => {
    await open(person);
    await press(person, 'Reply', { nth: 0 });
    await person.type('Two meters.');
    for (const at of [AT.docs, AT.drive]) person.answer(at, refusal(401));
    await press(person, 'Reply');
    await person.wait(1000);
    await person.capture();
  }),
];
