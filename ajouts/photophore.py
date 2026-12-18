# Photophore à parois pleines, standard ou empilable.
# Basé sur ABox de Boxes.py (Florian Festi, GPL v3 ou ultérieure).

from boxes.generators.abox import ABox


class Photophore(ABox):
    """Photophore à quatre parois pleines et fond emboîté."""

    description = "Photophore avec ou sans pieds et encoches d’empilage."

    def render(self):
        x, y, h = self.x, self.y, self.h
        empilable = self.bottom_edge == "s"

        # s : pieds inférieurs et trous pour le fond ; S : encoches supérieures complémentaires.
        # h/e : fond emboîté classique, haut droit.
        t1, t2, t3, t4 = ("SSSS" if empilable else "eeee")
        b = self.edges["s" if empilable else "h"]
        sideedge = "F"

        if self.outside:
            self.x = x = self.adjustSize(x, sideedge, sideedge)
            self.y = y = self.adjustSize(y)
            self.h = h = self.adjustSize(h, b, t1)

        with self.saved_context():
            self.rectangularWall(x, h, [b, sideedge, t1, sideedge],
                                 ignore_widths=[1, 6], move="up")
            self.rectangularWall(x, h, [b, sideedge, t3, sideedge],
                                 ignore_widths=[1, 6], move="up")

            if self.bottom_edge != "e":
                self.rectangularWall(x, y, "ffff", move="up")
            self.lid(x, y)

        self.rectangularWall(x, h, [b, sideedge, t3, sideedge],
                             ignore_widths=[1, 6], move="right only")
        self.rectangularWall(y, h, [b, "f", t2, "f"],
                             ignore_widths=[1, 6], move="up")
        self.rectangularWall(y, h, [b, "f", t4, "f"],
                             ignore_widths=[1, 6], move="up")
