# SPDX-License-Identifier: MIT
"""The commands of the Partailor workbench."""

from pathlib import Path

import FreeCAD
import FreeCADGui
from PySide import QtWidgets
from PySide.QtCore import QT_TRANSLATE_NOOP

from . import dialogs, document, fits

translate = FreeCAD.Qt.translate
_ICONS = Path(__file__).parent / "resources" / "icons"


def ask_code(doc):
    """Asks for a fit code and writes it into the document. True if it did."""
    window = FreeCADGui.getMainWindow()
    varset = document.find_clearances(doc)
    # A code just copied in Partailor is most likely the one to use.
    copied = fits.decode(QtWidgets.QApplication.clipboard().text())
    code = copied["code"] if copied else varset.FitCode if varset else document.last_code()
    dialog = dialogs.CodeDialog(window, code)
    if not dialog.exec() or not dialog.decoded:
        return False
    broken = document.apply_code(doc, dialog.decoded)
    document.remember_code(dialog.decoded["code"])
    if broken:
        dialogs.show_warning(window, translate(
            "Partailor", "With the new clearances these steps no longer work: {0}. Undo brings the old ones back."
        ).format(", ".join(o.Label for o in broken)))
    return True


class CodeCommand:
    def GetResources(self):
        return {
            "Pixmap": str(_ICONS / "code.svg"),
            "MenuText": QT_TRANSLATE_NOOP("Partailor_Code", "Fit code…"),
            "ToolTip": QT_TRANSLATE_NOOP(
                "Partailor_Code", "Paste your fit code from Partailor: all fits in this document follow it"),
        }

    def IsActive(self):
        return FreeCAD.ActiveDocument is not None

    def Activated(self):
        ask_code(FreeCAD.ActiveDocument)


class DimensionCommand:
    """Opens a dialog for the dimensions of the selection."""

    dialog = None

    def IsActive(self):
        return FreeCAD.ActiveDocument is not None

    def Activated(self):
        doc = FreeCAD.ActiveDocument
        window = FreeCADGui.getMainWindow()
        targets, subs, seen = [], [], set()
        for selected in FreeCADGui.Selection.getSelectionEx(doc.Name):
            for target in document.targets_of(selected.Object):
                key = (target.obj.Name, target.path)
                if key not in seen:
                    seen.add(key)
                    targets.append(target)
            subs.extend(selected.SubElementNames)
        if not targets:
            dialogs.show_warning(window, translate(
                "Partailor",
                "Select a dimension first: a sketch with a diameter or width, a hole, a cylinder or a box. "
                "A circle or line in a sketch needs a dimension of its own."))
            return
        if document.find_clearances(doc) is None and not ask_code(doc):
            return
        dialog = self.dialog(window, targets, document.pick(targets, subs), document.find_clearances(doc))
        if dialog.exec() and not document.set_formula(dialog.target(), dialog.formula()):
            dialogs.show_warning(window, translate(
                "Partailor", "The part no longer works with this size. Undo brings the old one back."))


class FitCommand(DimensionCommand):
    dialog = dialogs.FitDialog

    def GetResources(self):
        return {
            "Pixmap": str(_ICONS / "fit.svg"),
            "MenuText": QT_TRANSLATE_NOOP("Partailor_Fit", "Fit…"),
            "ToolTip": QT_TRANSLATE_NOOP("Partailor_Fit", "Let the selected dimension fit something: loose, sliding or press"),
        }


class ScrewCommand(DimensionCommand):
    dialog = dialogs.ScrewDialog

    def GetResources(self):
        return {
            "Pixmap": str(_ICONS / "screw.svg"),
            "MenuText": QT_TRANSLATE_NOOP("Partailor_Screw", "Screw hole…"),
            "ToolTip": QT_TRANSLATE_NOOP("Partailor_Screw", "Size the selected hole for a screw or a heat-set insert"),
        }


class StockCommand(DimensionCommand):
    dialog = dialogs.StockDialog

    def GetResources(self):
        return {
            "Pixmap": str(_ICONS / "stock.svg"),
            "MenuText": QT_TRANSLATE_NOOP("Partailor_Stock", "Bearing, magnet or battery…"),
            "ToolTip": QT_TRANSLATE_NOOP("Partailor_Stock", "Size the selected hole for a bought part by its name"),
        }


FreeCADGui.addCommand("Partailor_Code", CodeCommand())
FreeCADGui.addCommand("Partailor_Fit", FitCommand())
FreeCADGui.addCommand("Partailor_Screw", ScrewCommand())
FreeCADGui.addCommand("Partailor_Stock", StockCommand())
