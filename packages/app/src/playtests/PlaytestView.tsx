// One playtest: what it was, then what happened, in the words people at the table saw.
import { useEffect, useState } from 'react';
import { showPlaytest } from '../route';
import { useStore } from '../store';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { fetchPlaytest, type PlaytestReading, type QuestionAnswers } from './api';
import { duration, moment, toMarkdown, versionOf, when } from './format';

/** A playtest's summary and timeline, with a way to copy it out as Markdown. */
export function PlaytestView({ project, id }: Readonly<{ project: string; id: string }>) {
  const reading = useReading(project, id);
  const [copied, setCopied] = useState(false);
  const back = (
    <Button icon="left" onClick={() => showPlaytest()}>
      All playtests
    </Button>
  );
  if (!reading) return <PageHeader title="Playtest">{back}</PageHeader>;
  if ('error' in reading) {
    return (
      <>
        <PageHeader title="Playtest">{back}</PageHeader>
        <p className="error" role="alert">
          {reading.error}
        </p>
      </>
    );
  }
  const copy = () =>
    void navigator.clipboard.writeText(toMarkdown(reading)).then(() => setCopied(true));
  return (
    <>
      <PageHeader
        title={`Playtest at ${reading.table}`}
        subtitle={`${when(reading.started)} · ${duration(reading)}`}
      >
        <div className="playtest-actions">
          {back}
          <Button icon={copied ? 'check' : 'copy'} onClick={copy}>
            {copied ? 'Copied' : 'Copy as Markdown'}
          </Button>
        </div>
      </PageHeader>
      <dl className="playtest-facts">
        <dt>Players</dt>
        <dd>{reading.players.join(', ') || 'Nobody joined'}</dd>
        <dt>Version</dt>
        <dd className="playtest-version">{versionOf(reading)}</dd>
        <dt>Changes</dt>
        <dd>
          {reading.changes} to the table
          {reading.projectChanges > 0 && `, ${reading.projectChanges} to the components`}
        </dd>
        <dt>Notes</dt>
        <dd>{reading.notes}</dd>
      </dl>
      {reading.questions.length > 0 && <Answers questions={reading.questions} />}
      <h3>What happened</h3>
      <ol className="playtest-timeline">
        {reading.timeline.map((entry, i) => (
          <li key={i} className={`playtest-${entry.kind}`}>
            <time dateTime={entry.at}>{moment(entry.at)}</time>
            <span>{entry.text}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

/** What the players answered at the end, question by question. */
function Answers({ questions }: Readonly<{ questions: QuestionAnswers[] }>) {
  return (
    <section className="playtest-answers">
      <h3>Answers</h3>
      {questions.map((question, i) => (
        <div key={i} className="playtest-question">
          <h4>
            {question.text}
            {question.average !== undefined && (
              <span className="playtest-average">Average {question.average} of 5</span>
            )}
          </h4>
          {question.answers.length ? (
            <ul>
              {question.answers.map(({ name, value }, j) => (
                <li key={j}>
                  {name && <strong>{name}: </strong>}
                  {value}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No answers yet.</p>
          )}
        </div>
      ))}
    </section>
  );
}

/** One playtest, fetched again when a playtest starts or ends, as this one may have. */
function useReading(project: string, id: string): PlaytestReading | { error: string } | undefined {
  const [reading, setReading] = useState<PlaytestReading | { error: string }>();
  const running = useStore((s) => s.playtest?.id);
  useEffect(() => {
    let current = true;
    fetchPlaytest(project, id).then(
      (found) => current && setReading(found),
      (err: unknown) => current && setReading({ error: String(err) }),
    );
    return () => {
      current = false;
    };
  }, [project, id, running]);
  return reading;
}
