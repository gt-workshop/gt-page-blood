// The time for both versions, which a test sets with `Date.now`. How busy the computer is makes no difference then.

/** What a program of ours has to `provide` for that. It needs the package `js`. */
export const AT = `
/// The time of \`Date.now\`, which the test sets.
priv fn time() -> f64 { js.expr("Date.now()") }
priv layer At: std.sys.Clock {
    fn now() -> u64 { time().to_u64() * 1000000 }
    fn wall() -> std.time.Timestamp { std.time.Timestamp { ns: time().to_i64() * 1000000 } }
    fn zone_offset(_t: std.time.Timestamp) -> i64 fails { std.sys.IoError } { 0 }
    fn sleep(_d: std.time.Duration) {}
}`;
