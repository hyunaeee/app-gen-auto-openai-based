"""Check the standard-library runtime used by this project."""
import sys

if __name__ == "__main__":
    if sys.version_info < (3, 12):
        raise SystemExit("Python 3.12 or later is required")
    print("Python standard library ready")
