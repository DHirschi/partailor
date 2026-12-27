# SPDX-License-Identifier: MIT
"""Checks the add-on in a real FreeCAD, without a window:

    freecadcmd freecad/tests/check_document.py
"""

import os
import sys
import tempfile
import traceback
from pathlib import Path

ADDON = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ADDON))
import freecad  # noqa: E402

freecad.__path__.append(str(ADDON / "freecad"))

import FreeCAD as App  # noqa: E402
import Part  # noqa: E402
import Sketcher  # noqa: E402
from freecad.partailor import document, fits  # noqa: E402


def make_code(printed, external, comp, material=1, calibrated=1):
    values = list(printed) + list(external) + list(printed) + [comp]
    data = [material] + [x for v in values for x in divmod(round(v * 100) + 100, 32)] + [calibrated]
    data += divmod(sum(x * (i + 1) for i, x in enumerate(data)) % 1009, 32)
    return "PF1" + "".join(fits.ALPHABET[x] for x in data)


A = fits.decode(make_code((0.5, 0.3, 0.05), (0.6, 0.3, 0.1), 0.12))
B = fits.decode(make_code((0.7, 0.44, 0.15), (0.8, 0.42, -0.05), 0.2))


def sketch_on_top(body, name):
    s = body.newObject("Sketcher::SketchObject", name)
    s.AttachmentSupport = [(body.Origin.OriginFeatures[3], "")]
    s.MapMode = "FlatFace"
    s.AttachmentOffset = App.Placement(App.Vector(0, 0, 10), App.Rotation())
    return s


def near(a, b):
    assert abs(a - b) < 1e-6, f"{a} instead of {b}"


def main():
    doc = App.newDocument("Check")
    doc.UndoMode = 1
    body = doc.addObject("PartDesign::Body", "Body")
    box = body.newObject("PartDesign::AdditiveBox", "Box")
    box.Length, box.Width, box.Height = 60, 40, 10
    sk = sketch_on_top(body, "Holes")
    for i, x in enumerate((10, 25)):
        sk.addGeometry(Part.Circle(App.Vector(x, 10, 0), App.Vector(0, 0, 1), 4))
    named = sk.addConstraint(Sketcher.Constraint("Diameter", 0, 8))
    sk.renameConstraint(named, "rod")
    sk.addConstraint(Sketcher.Constraint("Radius", 1, 4))
    pocket = body.newObject("PartDesign::Pocket", "Pocket")
    pocket.Profile = sk
    pocket.Type = "ThroughAll"
    sk2 = sketch_on_top(body, "Screws")
    sk2.addGeometry(Part.Circle(App.Vector(45, 25, 0), App.Vector(0, 0, 1), 2))
    doc.recompute()
    hole = body.newObject("PartDesign::Hole", "Hole")
    hole.Profile = sk2
    hole.DepthType = "ThroughAll"
    hole.ThreadType = "ISOMetricProfile"
    hole.ThreadSize = next(s for s in hole.getEnumerationsOfProperty("ThreadSize") if s.startswith("M3"))
    doc.recompute()

    assert document.find_clearances(doc) is None
    assert document.apply_code(doc, A) == []
    vs = document.find_clearances(doc)
    assert document.values_of(vs) == A["values"] and vs.Material == "PETG" and vs.Calibrated

    # The pocket offers the dimensions of its sketch; the marked circle or constraint is found.
    targets = document.targets_of(pocket)
    assert [t.radius for t in targets] == [False, True], targets
    near(targets[1].value, 8)
    assert document.pick(targets, ["Edge2"]) == 1 and document.pick(targets, ["Constraint2"]) == 1
    assert document.pick(targets, ["Body.Pocket.Edge1"]) == 0 and document.pick(targets, []) == 0

    rod, radius = targets
    assert document.set_formula(rod, fits.fit_formula(vs.Name, 8, "slide", "external"))
    assert document.set_formula(radius, fits.fit_formula(vs.Name, 8, "press", "printed", radius=True))
    near(sk.Constraints[0].Value, 8.3)
    near(sk.Constraints[1].Value, (8 + 0.05 / 2) / 2)

    # A hole with a thread standard would ignore the formula: the standard is turned off.
    target = document.targets_of(hole)[0]
    assert target.thread_type() == "ISOMetricProfile"
    assert document.set_formula(target, fits.screw_formula(vs.Name, "M3", "through"))
    near(hole.Diameter.Value, 3.52)

    # FreeCAD keeps the formulas in a form the add-on reads again.
    for t, want in ((rod, ("external", "slide", False)), (radius, ("printed", "press", True))):
        got = fits.parse_formula(t.formula(), vs.Name)
        assert got and (got["mate"], got["fit"], got["radius"]) == want and got["nominal"] == 8, t.formula()

    # Pegs, boxes and cylinders outside of a body.
    cyl = doc.addObject("Part::Cylinder", "Cyl")
    peg = document.targets_of(cyl)[0]
    assert document.set_formula(peg, fits.fit_formula(vs.Name, 6, "slide", "printed", peg=True, radius=True))
    near(cyl.Radius.Value, (6 - 0.15) / 2)
    assert [t.path for t in document.targets_of(doc.addObject("Part::Box", "B"))] == ["Length", "Width"]
    assert document.targets_of(vs) == []

    # A new code moves everything, a second one does not add a second list, and undo goes back.
    assert document.apply_code(doc, B) == []
    assert len([o for o in doc.Objects if o.TypeId == "App::VarSet"]) == 1
    near(sk.Constraints[0].Value, 8.42)
    near(hole.Diameter.Value, 3.6)
    near(cyl.Radius.Value, (6 - 0.22) / 2)
    doc.undo()
    doc.recompute()
    near(sk.Constraints[0].Value, 8.3)
    assert document.find_clearances(doc).FitCode == A["code"]

    # Renamed and saved, the file works again after opening it.
    document.find_clearances(doc).Label = "Meine Spielmaße"
    path = os.path.join(tempfile.mkdtemp(), "check.FCStd")
    doc.saveAs(path)
    App.closeDocument(doc.Name)
    doc = App.openDocument(path)
    assert document.apply_code(doc, B) == []
    near(doc.Holes.Constraints[0].Value, 8.42)
    radii = {round(f.Surface.Radius * 2, 3) for f in doc.Body.Shape.Faces if hasattr(f.Surface, "Radius")}
    assert radii == {8.42, 8.075, 3.6}, radii
    print("Partailor: all checks passed in FreeCAD", ".".join(App.Version()[:3]))


try:
    main()
except Exception:
    traceback.print_exc()
    print("Partailor: a check FAILED")
sys.stdout.flush()
