// Adds up the `check()` calls of a run, so the last line says how many assertions
// ran, not only how many tests. Each test reports its count as a `checks` annotation.
export default class ChecksReporter {
    checks = 0;
    tests = 0;

    /** @param {import('playwright/test').TestCase} test @param {import('playwright/test').TestResult} result */
    onTestEnd(test, result) {
        if (result.status === 'skipped') return;
        this.tests += 1;
        const own = [...(result.annotations || []), ...test.annotations].find((a) => a.type === 'checks');
        if (own) this.checks += Number(own.description) || 0;
    }

    onEnd() {
        console.log(`\n${this.checks} checks ran in ${this.tests} tests.`);
    }
}
