# SPDX-License-Identifier: MIT
"""Fit codes, clearances and formulas. Plain Python without FreeCAD.

The numbers and rules are those of partailor.scad; packages/scad-lib/test/freecad.test.ts compares the two.
"""

import re

ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
MATERIALS = ("PLA", "PETG", "ABS/ASA", "TPU")
FITS = ("loose", "slide", "press")
MATES = ("external", "printed")

# Names of the clearances in the document. Saved files refer to them: never rename one.
CLEARANCES = (
    "PrintedLoose", "PrintedSlide", "PrintedPress",
    "ExternalLoose", "ExternalSlide", "ExternalPress",
    "ThreadLoose", "ThreadSlide", "ThreadPress",
    "HoleComp",
)


def decode(code):
    """The values in a fit code ("PF1-…") as a dict, or None if it is not a valid one."""
    chars = []
    for c in code.upper():
        if c == "-" or c.isspace():
            continue
        c = {"I": "1", "L": "1", "O": "0"}.get(c, c)
        if c not in ALPHABET:
            return None
        chars.append(c)
    if len(chars) != 27 or "".join(chars[:3]) != "PF1":
        return None
    d = [ALPHABET.index(c) for c in chars[3:]]
    data = d[:22]
    if sum(x * (i + 1) for i, x in enumerate(data)) % 1009 != d[22] * 32 + d[23] or data[0] >= len(MATERIALS):
        return None
    values = {name: (data[1 + 2 * k] * 32 + data[2 + 2 * k] - 100) / 100 for k, name in enumerate(CLEARANCES)}
    text = "".join(chars)
    return {
        "code": "-".join([text[:3]] + [text[i:i + 4] for i in range(3, 27, 4)]),
        "material": MATERIALS[data[0]],
        "calibrated": data[21] == 1,
        "values": values,
    }


def number(value):
    """A number for a formula: always with a dot, without rounding noise."""
    return f"{value:.4f}".rstrip("0").rstrip(".")


def clearance_name(fit, mate):
    return mate.capitalize() + fit.capitalize()


def fit_formula(varset, nominal, fit, mate, peg=False, radius=False):
    """The formula of a hole (or pocket) for, or a peg of, the nominal size.

    A bought object gets the whole clearance; between two printed parts each takes half of it.
    """
    half = " / 2" if mate == "printed" else ""
    text = f"{number(nominal)} mm {'-' if peg else '+'} {varset}.{clearance_name(fit, mate)}{half}"
    return f"({text}) / 2" if radius else text


def fit_size(values, nominal, fit, mate, peg=False):
    gap = values[clearance_name(fit, mate)] / (2 if mate == "printed" else 1)
    return nominal - gap if peg else nominal + gap


_FORMULA = re.compile(
    r"^\s*\(?\s*([\d.]+)\s*mm\s*([+-])\s*(\w+)\.(External|Printed)(Loose|Slide|Press)(\s*/\s*2)?\s*(\)\s*/\s*2)?\s*$"
)


def parse_formula(text, varset):
    """The choices behind a formula of fit_formula, or None for any other formula."""
    m = _FORMULA.match(text or "")
    if not m or m.group(3) != varset or (m.group(4) == "Printed") != bool(m.group(6)):
        return None
    if ("(" in text) != bool(m.group(7)):
        return None
    return {
        "nominal": float(m.group(1)), "peg": m.group(2) == "-", "mate": m.group(4).lower(),
        "fit": m.group(5).lower(), "radius": bool(m.group(7)),
    }


# Hole diameters in mm: size, through, insert (heat-set), tap (the screw cuts its own thread).
METRIC = (
    ("M2", 2.4, 3.2, 1.7),
    ("M2.5", 2.9, 3.6, 2.1),
    ("M3", 3.4, 4.0, 2.6),
    ("M4", 4.5, 5.6, 3.4),
    ("M5", 5.5, 6.4, 4.3),
    ("M6", 6.6, 8.0, 5.1),
    ("M8", 9.0, 10.0, 6.8),
)
WOOD = (
    ("wood3", 3),
    ("wood3.5", 3.5),
    ("wood4", 4),
    ("wood4.5", 4.5),
    ("wood5", 5),
    ("wood6", 6),
)
HOLE_TYPES = ("through", "insert", "tap")

# Bought parts: name, kind, outside diameter, height, bore in mm.
STOCK = (
    ("623", "bearing", 10, 4, 3),
    ("624", "bearing", 13, 5, 4),
    ("625", "bearing", 16, 5, 5),
    ("626", "bearing", 19, 6, 6),
    ("688", "bearing", 16, 5, 8),
    ("608", "bearing", 22, 7, 8),
    ("693", "bearing", 8, 4, 3),
    ("695", "bearing", 13, 4, 5),
    ("MR105", "bearing", 10, 4, 5),
    ("6800", "bearing", 19, 5, 10),
    ("6801", "bearing", 21, 5, 12),
    ("6802", "bearing", 24, 5, 15),
    ("6900", "bearing", 22, 6, 10),
    ("6000", "bearing", 26, 8, 10),
    ("6001", "bearing", 28, 8, 12),
    ("6002", "bearing", 32, 9, 15),
    ("6003", "bearing", 35, 10, 17),
    ("6004", "bearing", 42, 12, 20),
    ("6200", "bearing", 30, 9, 10),
    ("6201", "bearing", 32, 10, 12),
    ("6202", "bearing", 35, 11, 15),
    ("6203", "bearing", 40, 12, 17),
    ("6204", "bearing", 47, 14, 20),
    ("magnet5x2", "magnet", 5, 2, 0),
    ("magnet5x3", "magnet", 5, 3, 0),
    ("magnet6x2", "magnet", 6, 2, 0),
    ("magnet6x3", "magnet", 6, 3, 0),
    ("magnet8x2", "magnet", 8, 2, 0),
    ("magnet8x3", "magnet", 8, 3, 0),
    ("magnet8x5", "magnet", 8, 5, 0),
    ("magnet10x2", "magnet", 10, 2, 0),
    ("magnet10x3", "magnet", 10, 3, 0),
    ("magnet10x5", "magnet", 10, 5, 0),
    ("magnet12x2", "magnet", 12, 2, 0),
    ("magnet12x3", "magnet", 12, 3, 0),
    ("magnet15x3", "magnet", 15, 3, 0),
    ("magnet15x5", "magnet", 15, 5, 0),
    ("magnet20x2", "magnet", 20, 2, 0),
    ("magnet20x3", "magnet", 20, 3, 0),
    ("magnet20x5", "magnet", 20, 5, 0),
    ("magnet25x5", "magnet", 25, 5, 0),
    ("magnet30x5", "magnet", 30, 5, 0),
    ("AAA", "cell", 10.5, 44.5, 0),
    ("AA", "cell", 14.5, 50.5, 0),
    ("C", "cell", 26.2, 50, 0),
    ("D", "cell", 34.2, 61.5, 0),
    ("18650", "cell", 18.6, 65.2, 0),
    ("21700", "cell", 21.7, 70.2, 0),
    ("26650", "cell", 26.5, 65.4, 0),
    ("CR123A", "cell", 17, 34.5, 0),
    ("CR2016", "cell", 20, 1.6, 0),
    ("CR2025", "cell", 20, 2.5, 0),
    ("CR2032", "cell", 20, 3.2, 0),
    ("CR2450", "cell", 24.5, 5, 0),
    ("LR44", "cell", 11.6, 5.4, 0),
)


def screw_hole(size, kind):
    """The table diameter of a screw hole before the hole compensation, or None if there is no such hole."""
    for row in METRIC:
        if row[0] == size:
            return row[1 + HOLE_TYPES.index(kind)]
    for name, d in WOOD:
        if name == size and kind != "insert":
            return d + 0.5 if kind == "through" else d * 0.75
    return None


def screw_formula(varset, size, kind, radius=False):
    text = f"{number(screw_hole(size, kind))} mm + {varset}.HoleComp"
    return f"({text}) / 2" if radius else text


def stock_fit(kind):
    """Bearings and magnets are pressed in, battery cells slide."""
    return "slide" if kind == "cell" else "press"
