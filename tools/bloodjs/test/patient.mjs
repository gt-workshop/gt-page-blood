// Asks a program that was just built, which may never answer.
import { Worker } from 'node:worker_threads';

const ASKING = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  const { answer } = await import(workerData.url);
  for (const question of workerData.questions) {
    let said;
    try {
      said = await answer(question);
    } catch (error) {
      said = error.stack;
    }
    parentPort.postMessage(said);
  }
})();
`;

/**
 * What the function `answer` of this module says to each question. It runs in a thread of its own, which ends when it
 * says nothing for this many seconds. Then no other question with the same first word is asked.
 */
export async function patient(url, questions, seconds = 60) {
  const answers = [];
  const topic = (question) => question.split(' ')[0];
  while (answers.length < questions.length) {
    const worker = new Worker(ASKING, {
      eval: true,
      workerData: { url, questions: questions.slice(answers.length) },
    });
    const gaveUp = await new Promise((resolve) => {
      let timer;
      const wait = () => {
        clearTimeout(timer);
        if (answers.length === questions.length) return resolve(undefined);
        timer = setTimeout(
          () => resolve(`no answer in ${seconds} seconds`),
          seconds * 1000
        );
      };
      wait();
      worker.on('message', (said) => {
        answers.push(said);
        wait();
      });
      worker.on('error', (error) => {
        clearTimeout(timer);
        resolve(error.stack);
      });
    });
    await worker.terminate();
    if (gaveUp === undefined) break;
    const stuck = topic(questions[answers.length]);
    while (
      answers.length < questions.length &&
      topic(questions[answers.length]) === stuck
    )
      answers.push(gaveUp);
  }
  return answers;
}
