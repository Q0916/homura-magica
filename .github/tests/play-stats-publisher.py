"""Offline publisher tests. Run python3 .github/tests/play-stats-publisher.py."""
import contextlib
import os
import io
import json
from pathlib import Path
import tempfile
import textwrap
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

workflow = (Path(__file__).resolve().parents[1] / "workflows/play-stats-snapshot.yml").read_text(encoding="utf-8")
source = textwrap.dedent(workflow.split("python3 - <<'PYTHON'\n", 1)[1].split("\n          PYTHON", 1)[0])
keys = ["part-two", "ending-normal", "ending-true", "ending-good", "extra-all", "endings-all"]
routes = ["played-save-v1", *("saved-v1-" + k for k in keys)]
previous = {
    "version": 1, "checkedAt": "2026-12-14T15:47:45Z", "players": 11,
    "milestones": dict(zip(keys, [2, 1, 1, 1, 1])),
    "rawMilestones": dict(zip(keys, [2, 1, 0, 0, 1])),
    "minimumsApplied": ["ending-true", "ending-good"],
}
initial = [11, 2, 1, 0, 0, 1]


@contextlib.contextmanager
def working_directory(folder):
    before = Path.cwd()
    try:
        os.chdir(folder)
        yield
    finally:
        os.chdir(before)


class Publisher(unittest.TestCase):
    def run_job(self, values, *, error=False, alternate=None, age=0):
        requests = []

        def fetch(request, timeout):
            u = urlsplit(request.full_url)
            self.assertEqual((u.scheme, u.netloc), ("https", "homura-magica.goatcounter.com"))
            self.assertEqual(request.get_method(), "GET")
            self.assertIsNone(request.data)
            self.assertEqual(set(parse_qs(u.query)), {"start", "end"})
            index = ["/counter/" + k + ".json" for k in routes].index(u.path)
            requests.append(u.query)
            batch = alternate if len(requests) > 7 and alternate else values
            value = (batch + [0])[index]
            if value == "429":
                raise HTTPError(request.full_url, 429, "rate limit", {}, None)
            if value is None:
                raise OSError("simulated outage")
            data = io.BytesIO(json.dumps({"count": str(value)}).encode())
            data.code, data.headers = 200, {"Age": str(age)}
            if value == 0:
                raise HTTPError(request.full_url, 404, "no hits", data.headers, data)
            return data

        with tempfile.TemporaryDirectory() as directory, working_directory(directory):
            file = Path("play-stats-snapshot.json")
            original = json.dumps(previous)
            file.write_text(original)
            with patch("urllib.request.urlopen", fetch), patch("time.sleep") as wait, contextlib.redirect_stdout(io.StringIO()):
                if error:
                    with self.assertRaises((ValueError, OSError)):
                        exec(source, {})
                    self.assertEqual(file.read_text(), original)
                    if "429" in values:
                        self.assertEqual(len(requests), values.index("429") + 1)
                    return
                exec(source, {})
                self.assertEqual(wait.call_count, 12 if alternate else 6)
                wait.assert_called_with(0.5)
            self.assertEqual(len(requests), 14 if alternate else 7)
            self.assertEqual(len(set(requests)), 2 if alternate else 1)
            return json.loads(file.read_text())

    def test_time_advances_even_when_totals_do_not(self):
        result = self.run_job(initial)
        self.assertRegex(result["checkedAt"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertNotEqual(result["checkedAt"], previous["checkedAt"])
        for name in ("milestones", "rawMilestones"):
            self.assertEqual(result[name].pop("endings-all"), 0)
        self.assertEqual({**result, "checkedAt": previous["checkedAt"]}, previous)

    def test_intersection_has_its_own_counter(self):
        for n in (0, 1, 2):
            result = self.run_job([15, 5, 3, 4, 2, 1, n])
            self.assertEqual(result["milestones"]["endings-all"], n)
        self.run_job([15, 5, 1, 3, 2, 1, 2], error=True)
        self.run_job([15, 5, 3, 3, 1, 1, 2], error=True)

    def test_monotonic_counts_and_independent_normal_route(self):
        result = self.run_job(["1,203", 2, 7, 1, 0, 4])
        self.assertEqual(result["players"], 1203)
        self.assertEqual(result["milestones"], dict(zip(keys, [4, 7, 4, 4, 4, 0])))
        self.assertEqual(result["rawMilestones"], dict(zip(keys, [2, 7, 1, 0, 4, 0])))

    def test_alternate_range_on_regression(self):
        self.assertEqual(self.run_job([1, 1, 1, 0, 0, 1], alternate=initial)["players"], 11)

    def test_stop_immediately_on_rate_limit(self):
        self.run_job([28, 12, "429", 5, 6, 1, 1], error=True)

    def test_no_publication_on_invalid_input(self):
        for values in ([10, 2, 1, 0, 0, 1], [12, 1, 1, 0, 0, 1], [12, 13, 1, 0, 0, 1],
                       [12, 2, "?", 0, 0, 1], [12, 2, 1, None, 0, 1]):
            with self.subTest(values=values):
                self.run_job(values, error=True)
        self.run_job(initial, age=301, error=True)


if __name__ == "__main__":
    unittest.main()
