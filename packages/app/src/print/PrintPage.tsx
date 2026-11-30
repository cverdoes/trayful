// The print page: the box laid out on sheets of paper at real size, and the choices of what and how.
import Konva from 'konva';
import { useEffect, useMemo, useState } from 'react';
import { go, replaceQuery, route } from '../route';
import { useStore } from '../store';
import { Button } from '../ui/Button';
import { ChooseComponents } from './ChooseComponents';
import { ExportImages } from './ExportImages';
import { imageJobs } from './exportImages';
import {
  defaultOptions,
  loadOptions,
  saveOptions,
  writeOptions,
  type PrintOptions,
} from './options';
import { PrintSettings } from './PrintSettings';
import { PrintSheet } from './PrintSheet';
import { chosenComponents, designsOf, type Spec } from './selection';
import { printSheets, sheetsSummary } from './sheets';

/** Print-and-play sheets: the chosen components at real size, each sheet of fronts followed by its backs. */
export function PrintPage() {
  const view = useStore((s) => s.view);
  const [specs, setSpecs] = useState<Spec[]>();
  const project = route().project ?? view?.project;
  const defaults = useMemo(() => defaultOptions(navigator.languages), []);
  const [options, setOptions] = useState<PrintOptions>();

  useEffect(() => {
    // Sharper pictures on paper than on screen.
    Konva.pixelRatio = 4;
    document.body.classList.add('printing');
    if (!project) return;
    setOptions(loadOptions(project, location.search, defaults));
    void fetch(`/api/components?project=${encodeURIComponent(project)}`)
      .then((r) => r.json())
      .then((s: Spec[]) => setSpecs(s));
  }, [project, defaults]);

  const designs = useMemo(() => designsOf(specs ?? []), [specs]);
  if (!view || !specs || !options || !project) {
    return <div className="loading">Preparing sheets…</div>;
  }
  const change = (next: PrintOptions) => {
    setOptions(next);
    saveOptions(project, next, defaults);
    replaceQuery((params) => writeOptions(params, next, defaults));
  };
  const chosen = chosenComponents(designs, options.only, options.copies);
  const sheets = printSheets(chosen, view.types, options);

  return (
    <div className="print">
      <style>{`@page { size: ${sheets.size[0]}mm ${sheets.size[1]}mm; margin: 0; }`}</style>
      <header className="print-bar">
        <div className="print-bar-text">
          <h1>{view.name}: print and export</h1>
          <p className="muted">{sheetsSummary(sheets, options)}</p>
        </div>
        <Button onClick={() => go({ project: view.project, table: view.table })}>
          Back to the table
        </Button>
        <Button
          variant="primary"
          icon="printer"
          disabled={sheets.pages.length === 0}
          onClick={() => window.print()}
        >
          Print
        </Button>
        <ExportImages
          project={project}
          jobs={imageJobs(designs, view.types, options.only, options.sides)}
          options={options}
          assets={view.assets}
          onDpi={(dpi) => change({ ...options, dpi })}
        />
        <PrintSettings options={options} onChange={change} />
      </header>
      <div className="print-body">
        <ChooseComponents
          designs={designs}
          types={view.types}
          only={options.only}
          onChange={(only) => change({ ...options, only })}
        />
        <div className="print-sheets">
          {sheets.pages.map((page, i) => (
            <PrintSheet
              key={`${page.face}${i}`}
              page={page}
              size={sheets.size}
              bleed={options.bleed}
              guides={sheets.guides}
              assets={view.assets}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
