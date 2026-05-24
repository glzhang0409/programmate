"""Import legacy JSON banks into the SQLite bank store."""
import argparse
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from admin import bank_store


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--force', action='store_true')
    args = parser.parse_args()
    result = bank_store.init_from_legacy_json(force=args.force)
    print(result)
    print('db:', bank_store.db_path())


if __name__ == '__main__':
    main()
