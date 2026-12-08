import { type ReactNode } from 'react';
import { splitMeasurements } from '../src/theme/typography';
export function Measured({ children }: { children: ReactNode }) {
  const values = Array.isArray(children) ? children : [children];
  if (!values.every((v) => typeof v === 'string' || typeof v === 'number'))
    return <>{children}</>;
  const runs = splitMeasurements(values.join(''));
  return (
    <>
      {runs.length
        ? runs.map((run, i) =>
            run.numeric ? (
              <span className="measurement" key={i}>
                {run.text}
              </span>
            ) : (
              run.text
            ),
          )
        : children}
    </>
  );
}
