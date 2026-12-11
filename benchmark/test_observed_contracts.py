import importlib.util
from pathlib import Path
import unittest
from threading import Lock
import asyncio

SPEC = importlib.util.spec_from_file_location("trace_python_contracts", Path(__file__).resolve().parents[1] / "tools" / "trace_python_contracts.py")
M = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(M)

DATA = {"change":"Example contract change","symbols":["api:Client.do"],"workflows":[{"id":"a","title":"Test A"},{"id":"b","title":"Test B"}]}


class TraceTests(unittest.TestCase):
    def snapshots(self):
        sig = {"api:Client.do":{"accepted":["one","two"],"wildcard":False}}
        a = {"format":M.FORMAT,"manifestSha256":M.digest(DATA),"signatures":sig,"observations":{
              "a":{"status":"observed","calls":[["api:Client.do","one","sample.run:5"]]},
              "b":{"status":"probe-failed","calls":[]}}}
        b = {**a,"signatures":{"api:Client.do":{"accepted":["two"],"wildcard":False}}}
        return a,b

    def test_missing_and_failed_probes_are_not_linked(self):
        a,b = self.snapshots()
        result = M.build(DATA,a,b)
        self.assertEqual(result["observations"]["a"]["matched"],["api:Client.do:one"])
        self.assertEqual(result["observations"]["b"]["status"],"probe-failed")
        self.assertNotIn("b", {x["from"] for x in result["case"]["edges"]})

    def test_wildcard_does_not_prove_that_a_keyword_is_rejected(self):
        a,b = self.snapshots()
        b["signatures"]["api:Client.do"]["wildcard"] = True
        with self.assertRaisesRegex(ValueError,"No definite"):
            M.build(DATA,a,b)

    def test_mismatched_snapshots_cannot_be_paired(self):
        a,b = self.snapshots()
        b["manifestSha256"] = "not-the-same-case"
        with self.assertRaisesRegex(ValueError,"exact manifest"):
            M.build(DATA,a,b)

    def test_argument_values_stay_out_of_trace_and_async_await_still_works(self):
        SECRET = "hypothetical-secret-value"
        def sync(*, password=None):
            return password
        async def lazy(*, token=None):
            return token
        pending=set()
        self.assertEqual(M.wrap(sync,"a:sync",pending,Lock())(password=SECRET),SECRET)
        self.assertEqual(asyncio.run(M.wrap(lazy,"a:lazy",pending,Lock())(token=SECRET)),SECRET)
        self.assertEqual({key for _,key,_ in pending if key},{"password","token"})
        self.assertNotIn(SECRET,str(pending))
        self.assertTrue(all("/" not in caller for _,_,caller in pending))
