// question.ts
import { stdin as input, stdout as output } from 'node:process';
import * as readline from 'node:readline';
import { init } from './pjmake';

const questions: string[] = ['project name or path:'];

const answers: string[] = [];

function shellInputHandler(
  rl: readline.Interface,
  index: number,
  sdkVersion?: string
) {
  try {
    if (index >= questions.length) {
      rl.close();
      console.log('\n project created');
      questions.forEach((q, i) => {
        console.log(`- ${q} ${answers[i]}`);
      });
      return;
    }

    rl.question(questions[index] + ' ', (answer) => {
      answers.push(answer);
      if (index === questions.length - 1) {
        // Last answer received; run initializer with provided project name
        init(answers[0], sdkVersion);
        rl.close();
      } else {
        shellInputHandler(rl, index + 1, sdkVersion);
      }
    });
  } catch (error) {
    console.error(`Error: ${(error as Error).message}`);
    process.exit(1);
  }
}

export default function shellHandler(sdkVersion?: string) {
  // Created lazily: opening stdin at import time would hold the event loop
  // open (and swallow input) for every other vx3 command.
  const rl = readline.createInterface({ input, output });
  shellInputHandler(rl, 0, sdkVersion);
}
