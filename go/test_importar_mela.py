import io
import json
import unittest
from zipfile import ZipFile

from importar_mela import import_archive


def archive(*entries):
    result = io.BytesIO()
    with ZipFile(result, "w") as output:
        for index, entry in enumerate(entries):
            output.writestr(f"{index}.melarecipe", json.dumps(entry))
    result.seek(0)
    return result


class ImportTest(unittest.TestCase):
    recipe = dict(id="demo-a", title="Sopa lunar", ingredients="Agua", instructions="Remover", images=[])

    def test_dry_run_and_repeatable_ids(self):
        data = archive(self.recipe, dict(self.recipe, id="demo-b"))
        self.assertEqual(import_archive(data), 2)
        calls = []
        for _ in range(2):
            import_archive(data, lambda *args: calls.append(args))
        self.assertEqual(calls[:2], calls[2:])
        self.assertNotEqual(calls[0][0], calls[1][0])

    def test_validate_all_before_write(self):
        for bad in [self.recipe, dict(self.recipe, id="demo-b", images=["!"])]:
            with self.assertRaises(ValueError):
                import_archive(archive(self.recipe, bad), lambda *_: self.fail("escritura prematura"))


if __name__ == "__main__":
    unittest.main()
