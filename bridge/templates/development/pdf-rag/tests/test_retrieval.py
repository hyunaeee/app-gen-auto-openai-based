import unittest
import json
import tempfile
from unittest.mock import patch
from backend.service import chunks, connect, digest, post, tokens
from backend.server import Rejected


class Retrieval(unittest.TestCase):
    def test_korean_search_and_embedding_free_chunks(self):
        self.assertIn("예약일", tokens("예약일은?"))
        self.assertNotIn("what", tokens("What day?"))
        pieces = chunks("가" * 600 + "끝")
        self.assertTrue(pieces[-1].endswith("끝"))
        self.assertEqual(pieces[0][-40:], pieces[1][:40])

    def test_document_reader_cannot_spend_model_budget(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict("os.environ", {"DATA_DIR": folder, "ENABLE_MODEL":"1", "MODEL_ACCESS_TOKEN":"x"*32}):
            with connect() as db:
                db.execute("INSERT INTO documents VALUES (?,?,?)", ("test", digest("document-token"), 9999999999))
                db.execute("INSERT INTO chunks VALUES (?,?,?)", ("test", 1, "Public sample"))
            body = json.dumps({"documentId":"test", "question":"sample", "allowModel":True}).encode()
            with self.assertRaises(Rejected) as refused:
                post("/api/questions","application/json",body,{"Authorization":"Bearer document-token"},Rejected)
            self.assertEqual(refused.exception.status,403)
