// What is marked in a document, as our test programs and the original say it.

export const marks = `
/// A mark, with the place in the report of what was found there.
@derive(json.Json)
struct Mark { from: u64, to: u64, name: str, index: Option<u64> }
fn marks_in(s: grading.State, p: doc.Pool, d: doc.Node) -> Vec<Mark> {
    let .Some(report) = s.report else { return [] }
    let marks = [Mark {
        from: p.to_units(d, m.from)
        to: p.to_units(d, m.to)
        name: if m.look is .Issue { name, color } { "$name \${color ?? ""}" } else { "" }
        index: report.findings.find_index({ f => f.id == m.number })
    } for m in s.marks.all()]
    marks.sort_by { a, b => a.from.cmp(b.from).then(a.to.cmp(b.to)) }
    marks
}
`;

/** The same for what the original's plugin keeps, where `findings` are those of its report. */
export function marksOf({ decorations, issues }, findings) {
  const marks = decorations
    .find()
    .map(({ from, to, type: { attrs }, spec }) => {
      const index = findings.indexOf(issues[spec.issue]);
      const name = `${attrs.class.replace('gt-issue gt-', '')} ${attrs.style?.replace('--mark:', '') ?? ''}`;
      return { from, to, name, index: index < 0 ? undefined : index };
    });
  return marks.sort((a, b) => a.from - b.from || a.to - b.to);
}
