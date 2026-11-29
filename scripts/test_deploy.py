import io
import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("deploy", Path(__file__).resolve().parent.parent / "deploy.py")
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class DeployTests(unittest.TestCase):
    def test_uploads_complete_build(self):
        with tempfile.TemporaryDirectory() as directory:
            build = Path(directory)
            (build / "index.html").write_text("new content")
            (build / "sw.js").write_text("service worker")
            response = Mock(status_code=200)
            response.json.return_value = {"uploaded": 2, "failed": []}
            with patch.object(deploy.requests, "post", return_value=response) as post:
                self.assertTrue(deploy.deploy_bundle(build))
            archive = post.call_args.kwargs["files"]["archive"][1]
            with zipfile.ZipFile(io.BytesIO(archive)) as zipped:
                self.assertEqual(zipped.read("index.html"), b"new content")
                self.assertEqual(zipped.read("sw.js"), b"service worker")

    def test_empty_build_fails_without_uploading(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(deploy.requests, "post") as post:
                self.assertFalse(deploy.deploy_bundle(Path(directory)))
                post.assert_not_called()

    def test_partial_upload_failure_fails_deployment(self):
        with tempfile.TemporaryDirectory() as directory:
            build = Path(directory)
            (build / "index.html").write_text("content")
            response = Mock(status_code=200)
            response.json.return_value = {
                "uploaded": 0,
                "failed": [{"path": "index.html", "error": "failed"}],
            }
            with patch.object(deploy.requests, "post", return_value=response), \
                    patch.object(deploy, "DEPLOY_MAX_RETRIES", 1):
                self.assertFalse(deploy.deploy_bundle(build))


if __name__ == "__main__":
    unittest.main()
