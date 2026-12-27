# SPDX-License-Identifier: MIT
"""The clearances in a document and the dimensions that use them. Works without FreeCAD's window."""

import re

import FreeCAD

from . import fits

translate = FreeCAD.Qt.translate

_PREFS = "User parameter:BaseApp/Preferences/Mod/Partailor"
_SIZES = {
    "Part::Cylinder": ("Radius",),
    "PartDesign::AdditiveCylinder": ("Radius",),
    "PartDesign::SubtractiveCylinder": ("Radius",),
    "Part::Box": ("Length", "Width"),
    "PartDesign::AdditiveBox": ("Length", "Width"),
    "PartDesign::SubtractiveBox": ("Length", "Width"),
    "PartDesign::Hole": ("Diameter",),
}


def last_code():
    return FreeCAD.ParamGet(_PREFS).GetString("FitCode", "")


def remember_code(code):
    FreeCAD.ParamGet(_PREFS).SetString("FitCode", code)


def find_clearances(doc):
    """The document's clearances, or None. Found by its properties: people may rename its label."""
    for obj in doc.Objects:
        if obj.TypeId == "App::VarSet" and "FitCode" in obj.PropertiesList and "HoleComp" in obj.PropertiesList:
            return obj
    return None


def values_of(varset):
    return {name: float(getattr(varset, name).Value) for name in fits.CLEARANCES}


def apply_code(doc, decoded):
    """Writes a decoded fit code into the document and recomputes it. Returns the objects that no longer work."""
    broken = {o.Name for o in doc.Objects if not o.isValid()}
    doc.openTransaction(translate("Partailor", "Fit code"))
    try:
        varset = find_clearances(doc)
        if varset is None:
            varset = doc.addObject("App::VarSet", "Partailor")
            varset.addProperty("App::PropertyString", "FitCode", "Partailor", "Fit code from Partailor")
            varset.addProperty("App::PropertyString", "Material", "Partailor", "Material of the fit profile")
            varset.addProperty("App::PropertyBool", "Calibrated", "Partailor", "Whether the profile is calibrated")
            for name in fits.CLEARANCES:
                varset.addProperty("App::PropertyDistance", name, "Clearances", "Clearance in mm, on the diameter or width")
            # Changed with a new fit code, not by hand: the code and the values must match.
            for name in ("FitCode", "Material", "Calibrated") + fits.CLEARANCES:
                varset.setEditorMode(name, 1)
        varset.FitCode = decoded["code"]
        varset.Material = decoded["material"]
        varset.Calibrated = decoded["calibrated"]
        for name, value in decoded["values"].items():
            setattr(varset, name, value)
        doc.recompute()
    except Exception:
        doc.abortTransaction()
        raise
    doc.commitTransaction()
    return [o for o in doc.Objects if not o.isValid() and o.Name not in broken]


class Target:
    """A dimension that can take a formula."""

    def __init__(self, obj, path, label, value, radius=False, index=None):
        self.obj = obj
        self.path = path
        self.label = label
        self.radius = radius
        self.index = index
        self.value = value * 2 if radius else value

    def formula(self):
        paths = {self.path}
        if self.index is not None:
            paths.add(f"Constraints[{self.index}]")
        for path, text in self.obj.ExpressionEngine:
            if path.lstrip(".") in paths:
                return text
        return ""

    def thread_type(self):
        """The thread standard of a hole that sets its diameter itself, else an empty string."""
        kind = getattr(self.obj, "ThreadType", "None") if self.obj.TypeId == "PartDesign::Hole" else "None"
        return "" if kind == "None" else kind


def _sketch_targets(sketch):
    names = {
        "Diameter": translate("Partailor", "Diameter"),
        "Radius": translate("Partailor", "Radius"),
        "Distance": translate("Partailor", "Distance"),
        "DistanceX": translate("Partailor", "Width"),
        "DistanceY": translate("Partailor", "Height"),
    }
    out = []
    for i, c in enumerate(sketch.Constraints):
        if c.Type not in names or not c.Driving or c.Value <= 0:
            continue
        path = f"Constraints.{c.Name}" if c.Name else f"Constraints[{i}]"
        name = c.Name or f"{names[c.Type]} {i + 1}"
        out.append(Target(sketch, path, f"{sketch.Label}: {name}", c.Value, c.Type == "Radius", i))
    return out


def targets_of(obj):
    if obj.TypeId == "Sketcher::SketchObject":
        return _sketch_targets(obj)
    if obj.TypeId in _SIZES:
        names = {
            "Radius": translate("Partailor", "Radius"),
            "Diameter": translate("Partailor", "Diameter"),
            "Length": translate("Partailor", "Length"),
            "Width": translate("Partailor", "Width"),
        }
        return [
            Target(obj, prop, f"{obj.Label}: {names[prop]}", getattr(obj, prop).Value, prop == "Radius")
            for prop in _SIZES[obj.TypeId]
        ]
    profile = getattr(obj, "Profile", None)
    sketch = profile[0] if isinstance(profile, tuple) and profile else None
    if sketch is not None and sketch.TypeId == "Sketcher::SketchObject":
        return _sketch_targets(sketch)
    return []


def pick(targets, sub_names):
    """The dimension the user marked: itself, or the only one on the marked circle or line. Else the first."""
    for sub in sub_names:
        name = sub.rsplit(".", 1)[-1]
        m = re.fullmatch(r"Constraint(\d+)", name)
        if m:
            for i, t in enumerate(targets):
                if t.index == int(m.group(1)) - 1:
                    return i
        m = re.fullmatch(r"Edge(\d+)", name)
        if m:
            for i, t in enumerate(targets):
                if t.index is not None and t.obj.Constraints[t.index].First == int(m.group(1)) - 1:
                    return i
    return 0


def set_formula(target, formula):
    """Lets a dimension follow a formula, as one step to undo. False if the part no longer works with it."""
    doc = target.obj.Document
    broken = {o.Name for o in doc.Objects if not o.isValid()}
    doc.openTransaction(translate("Partailor", "Fit"))
    try:
        if target.thread_type():
            # A thread standard sets the diameter itself and would ignore the formula.
            target.obj.Threaded = False
            target.obj.ThreadType = "None"
        target.obj.setExpression(target.path, formula)
        doc.recompute()
    except Exception:
        doc.abortTransaction()
        raise
    doc.commitTransaction()
    return all(o.isValid() or o.Name in broken for o in doc.Objects)
