# Offline Python checkers

The launcher bundles the original pure-Python wheels from PyPI. Each wheel retains its upstream license and distribution metadata. The launcher verifies the SHA-256 digests in `tools.json` before extracting them inside the disposable test container.

| Distribution | Release |
| --- | --- |
| Pyflakes | [3.4.0](https://pypi.org/project/pyflakes/3.4.0/) |
| mypy | [1.15.0](https://pypi.org/project/mypy/1.15.0/) |
| mypy_extensions | [1.1.0](https://pypi.org/project/mypy-extensions/1.1.0/) |
| pathspec | [0.12.1](https://pypi.org/project/pathspec/0.12.1/) |
| typing_extensions | [4.13.2](https://pypi.org/project/typing-extensions/4.13.2/) |

Pyflakes parses every Python source in the ZIP. mypy checks annotated code and the bodies of unannotated functions with a launcher-owned configuration. Third-party imports without type information remain untyped.
