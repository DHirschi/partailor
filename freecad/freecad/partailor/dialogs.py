# SPDX-License-Identifier: MIT
"""The dialogs behind the four commands."""

import FreeCAD
from PySide import QtCore, QtWidgets

from . import document, fits

translate = FreeCAD.Qt.translate


def mm(value):
    return QtCore.QLocale().toString(float(value), "f", 2) + " mm"


def show_warning(parent, text):
    QtWidgets.QMessageBox.warning(parent, "Partailor", text)


class CodeDialog(QtWidgets.QDialog):
    """Takes a fit code and shows at once whether it is a valid one."""

    def __init__(self, parent, code):
        super().__init__(parent)
        self.setWindowTitle(translate("Partailor", "Fit code"))
        self.decoded = None
        layout = QtWidgets.QVBoxLayout(self)
        intro = QtWidgets.QLabel(translate(
            "Partailor",
            "Copy your fit code in Partailor (in the profile) and paste it here. Dimensions with a fit then use the "
            "clearances of your printer and material.",
        ))
        intro.setWordWrap(True)
        layout.addWidget(intro)
        self.edit = QtWidgets.QLineEdit()
        self.edit.setPlaceholderText("PF1-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX")
        self.edit.setMinimumWidth(500)
        self.edit.setClearButtonEnabled(True)
        layout.addWidget(self.edit)
        self.status = QtWidgets.QLabel()
        self.status.setWordWrap(True)
        self.status.setMinimumHeight(self.fontMetrics().height() * 5)
        self.status.setAlignment(QtCore.Qt.AlignmentFlag.AlignTop | QtCore.Qt.AlignmentFlag.AlignLeft)
        layout.addWidget(self.status)
        self.buttons = _buttons(self)
        layout.addWidget(self.buttons)
        self.edit.textChanged.connect(self.update_status)
        self.edit.setText(code)
        self.edit.selectAll()
        self.update_status()

    def update_status(self):
        text = self.edit.text().strip()
        self.decoded = fits.decode(text)
        if self.decoded:
            v = self.decoded["values"]
            lines = [
                self.decoded["material"] + " · " + (
                    translate("Partailor", "calibrated") if self.decoded["calibrated"]
                    else translate("Partailor", "not calibrated yet: these are starting values")
                ),
                translate("Partailor", "Around bought parts: loose {0}, sliding {1}, press {2}").format(
                    mm(v["ExternalLoose"]), mm(v["ExternalSlide"]), mm(v["ExternalPress"])),
                translate("Partailor", "Between printed parts: loose {0}, sliding {1}, press {2}").format(
                    mm(v["PrintedLoose"]), mm(v["PrintedSlide"]), mm(v["PrintedPress"])),
            ]
            self.status.setText("\n".join(lines))
        elif text:
            self.status.setText(translate(
                "Partailor", "This is not a complete fit code. It starts with PF1 and has 27 letters and digits; check it for typos."))
        else:
            self.status.setText("")
        self.buttons.button(QtWidgets.QDialogButtonBox.StandardButton.Ok).setEnabled(self.decoded is not None)


def _buttons(dialog):
    kinds = QtWidgets.QDialogButtonBox.StandardButton
    buttons = QtWidgets.QDialogButtonBox(kinds.Ok | kinds.Cancel)
    buttons.button(kinds.Ok).setText(translate("Partailor", "Apply"))
    buttons.button(kinds.Cancel).setText(translate("Partailor", "Cancel"))
    buttons.accepted.connect(dialog.accept)
    buttons.rejected.connect(dialog.reject)
    return buttons


class _Choice(QtWidgets.QWidget):
    """A row of options, one of them chosen."""

    changed = QtCore.Signal()

    def __init__(self, options, value):
        super().__init__()
        row = QtWidgets.QHBoxLayout(self)
        row.setContentsMargins(0, 0, 0, 0)
        self.buttons = {}
        for key, label in options:
            button = QtWidgets.QRadioButton(label)
            button.toggled.connect(lambda on: on and self.changed.emit())
            row.addWidget(button)
            self.buttons[key] = button
        row.addStretch()
        self.set(value)

    def value(self):
        return next(key for key, button in self.buttons.items() if button.isChecked())

    def set(self, value):
        self.buttons[value].setChecked(True)


class _DimensionDialog(QtWidgets.QDialog):
    """Chooses a dimension, shows its new size and formula. Subclasses add the rows in between."""

    title = ""

    def __init__(self, parent, targets, index, varset):
        super().__init__(parent)
        self.setWindowTitle(self.title)
        self.targets = targets
        self.varset = varset
        self.values = document.values_of(varset)
        layout = QtWidgets.QVBoxLayout(self)
        self.form = QtWidgets.QFormLayout()
        layout.addLayout(self.form)
        self.target_box = QtWidgets.QComboBox()
        for t in targets:
            self.target_box.addItem(f"{t.label} ({mm(t.value / 2 if t.radius else t.value)})")
        self.target_box.setCurrentIndex(index)
        self.form.addRow(translate("Partailor", "Dimension"), self.target_box)
        self.add_rows()
        self.result_label = QtWidgets.QLabel()
        self.result_label.setTextInteractionFlags(QtCore.Qt.TextInteractionFlag.TextSelectableByMouse)
        self.form.addRow(translate("Partailor", "New size"), self.result_label)
        self.note = QtWidgets.QLabel()
        self.note.setWordWrap(True)
        layout.addWidget(self.note)
        self.buttons = _buttons(self)
        layout.addWidget(self.buttons)
        self.target_box.currentIndexChanged.connect(self.target_changed)
        self.setMinimumWidth(440)
        self.target_changed()

    def target(self):
        return self.targets[self.target_box.currentIndex()]

    def add_rows(self):
        raise NotImplementedError

    def target_changed(self):
        self.refresh()

    def size(self):
        """The new diameter or width in mm."""
        raise NotImplementedError

    def formula(self):
        raise NotImplementedError

    def refresh(self):
        target = self.target()
        size = self.size()
        shown = mm(size / 2 if target.radius else size)
        self.result_label.setText(f"<b>{shown}</b>&nbsp;&nbsp; {self.formula()}")
        notes = []
        old = target.formula()
        if old and self.varset.Name + "." not in old:
            notes.append(translate("Partailor", "This replaces the formula of the dimension: {0}").format(old))
        if target.thread_type():
            notes.append(translate("Partailor", "This turns off the hole's thread standard ({0}), which would set the diameter itself.").format(target.thread_type()))
        if not self.varset.Calibrated:
            notes.append(translate("Partailor", "The fit code is not calibrated yet: print a small test piece first."))
        self.note.setText("\n".join(notes))
        self.note.setVisible(bool(notes))
        self.buttons.button(QtWidgets.QDialogButtonBox.StandardButton.Ok).setEnabled(size > 0)


def _fit_choice(value="slide"):
    return _Choice([
        ("loose", translate("Partailor", "Loose")),
        ("slide", translate("Partailor", "Sliding")),
        ("press", translate("Partailor", "Press")),
    ], value)


class FitDialog(_DimensionDialog):
    """A hole, pocket or peg that fits something of a known size."""

    def __init__(self, *args):
        self.title = translate("Partailor", "Fit")
        super().__init__(*args)

    def add_rows(self):
        self.nominal = QtWidgets.QDoubleSpinBox()
        self.nominal.setRange(0.1, 2000)
        self.nominal.setDecimals(2)
        self.nominal.setSingleStep(0.1)
        self.nominal.setSuffix(" mm")
        self.shape = _Choice([
            ("hole", translate("Partailor", "Hole or pocket")),
            ("peg", translate("Partailor", "Peg or insert")),
        ], "hole")
        self.mate = _Choice([
            ("external", translate("Partailor", "Bought or real")),
            ("printed", translate("Partailor", "Also printed")),
        ], "external")
        self.fit = _fit_choice()
        self.form.addRow(translate("Partailor", "Nominal size"), self.nominal)
        self.form.addRow(translate("Partailor", "This part has the"), self.shape)
        self.form.addRow(translate("Partailor", "The other part is"), self.mate)
        self.form.addRow(translate("Partailor", "Fit"), self.fit)
        self.nominal.valueChanged.connect(self.refresh)
        for choice in (self.shape, self.mate, self.fit):
            choice.changed.connect(self.refresh)

    def target_changed(self):
        target = self.target()
        known = fits.parse_formula(target.formula(), self.varset.Name)
        if known:
            self.nominal.setValue(known["nominal"])
            self.shape.set("peg" if known["peg"] else "hole")
            self.mate.set(known["mate"])
            self.fit.set(known["fit"])
        else:
            self.nominal.setValue(target.value)
        self.refresh()

    def size(self):
        return fits.fit_size(self.values, self.nominal.value(), self.fit.value(), self.mate.value(), self.shape.value() == "peg")

    def formula(self):
        return fits.fit_formula(
            self.varset.Name, self.nominal.value(), self.fit.value(), self.mate.value(),
            self.shape.value() == "peg", self.target().radius)


class ScrewDialog(_DimensionDialog):
    """A hole for a screw or a heat-set insert."""

    def __init__(self, *args):
        self.title = translate("Partailor", "Screw hole")
        super().__init__(*args)

    def add_rows(self):
        self.size_box = QtWidgets.QComboBox()
        for row in fits.METRIC:
            self.size_box.addItem(row[0], row[0])
        for name, d in fits.WOOD:
            self.size_box.addItem(translate("Partailor", "Wood screw {0} mm").format(QtCore.QLocale().toString(d)), name)
        self.size_box.setCurrentIndex(self.size_box.findData("M3"))
        self.kind = _Choice([
            ("through", translate("Partailor", "Through")),
            ("insert", translate("Partailor", "Heat-set insert")),
            ("tap", translate("Partailor", "Screw cuts the thread")),
        ], "through")
        self.form.addRow(translate("Partailor", "Screw"), self.size_box)
        self.form.addRow(translate("Partailor", "Hole"), self.kind)
        self.size_box.currentIndexChanged.connect(self.screw_changed)
        self.kind.changed.connect(self.refresh)

    def screw_changed(self):
        wood = fits.screw_hole(self.size_box.currentData(), "insert") is None
        if wood and self.kind.value() == "insert":
            self.kind.set("through")
        self.kind.buttons["insert"].setEnabled(not wood)
        self.refresh()

    def size(self):
        return fits.screw_hole(self.size_box.currentData(), self.kind.value()) + self.values["HoleComp"]

    def formula(self):
        return fits.screw_formula(self.varset.Name, self.size_box.currentData(), self.kind.value(), self.target().radius)


class StockDialog(_DimensionDialog):
    """A pocket for a bearing, magnet or battery by its name."""

    def __init__(self, *args):
        self.title = translate("Partailor", "Bearing, magnet or battery")
        super().__init__(*args)

    def add_rows(self):
        self.kind = _Choice([
            ("bearing", translate("Partailor", "Bearing")),
            ("magnet", translate("Partailor", "Magnet")),
            ("cell", translate("Partailor", "Battery")),
        ], "bearing")
        self.part = QtWidgets.QComboBox()
        self.part.setMaxVisibleItems(14)
        self.depth = QtWidgets.QLabel()
        self.fit = _fit_choice("press")
        self.form.addRow(translate("Partailor", "Kind"), self.kind)
        self.form.addRow(translate("Partailor", "Part"), self.part)
        self.form.addRow(translate("Partailor", "Its height"), self.depth)
        self.form.addRow(translate("Partailor", "Fit"), self.fit)
        self.kind.changed.connect(self.kind_changed)
        self.part.currentIndexChanged.connect(self.refresh)
        self.fit.changed.connect(self.refresh)
        self.fill()

    def fill(self):
        locale = QtCore.QLocale()
        self.part.blockSignals(True)
        self.part.clear()
        for name, kind, d, h, _bore in fits.STOCK:
            if kind == self.kind.value():
                label = f"{locale.toString(float(d), 'g', 4)} × {locale.toString(float(h), 'g', 4)} mm"
                self.part.addItem(label if kind == "magnet" else f"{name} ({label})", (d, h))
        first = self.part.findText("608", QtCore.Qt.MatchFlag.MatchStartsWith)
        self.part.setCurrentIndex(max(first, 0))
        self.part.blockSignals(False)

    def kind_changed(self):
        self.fill()
        self.fit.set(fits.stock_fit(self.kind.value()))
        self.refresh()

    def refresh(self):
        self.depth.setText(mm(self.part.currentData()[1]))
        super().refresh()

    def size(self):
        return fits.fit_size(self.values, self.part.currentData()[0], self.fit.value(), "external")

    def formula(self):
        return fits.fit_formula(self.varset.Name, self.part.currentData()[0], self.fit.value(), "external", radius=self.target().radius)
