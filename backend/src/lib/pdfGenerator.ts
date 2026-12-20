import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { loadOmrTemplateV1 } from "./omrTemplate.js";

const MM_TO_PT = 72 / 25.4;
const mm = (val: number): number => val * MM_TO_PT;

function renderDocToBuffer(buildFn: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "portrait",
      margin: 0,
      autoFirstPage: true,
      info: {
        Producer: "GanitSathi",
        Creator: "GanitSathi",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    buildFn(doc);
    doc.end();
  });
}

export interface OmrSheetPdfInput {
  institutionName: string;
  institutionCode: string;
  examTitle: string;
  examCode: string;
  standardNumber: number;
  division: string;
  totalQuestions: number;
  sheetSerial: string;
  signedQrString: string;
}

/**
 * Generates a fixed, versioned A4 portrait blank OMR PDF using exact coordinates
 * loaded from omr-service/template-v1.0-coords.json.
 */
export async function buildOmrSheetPdf(input: OmrSheetPdfInput): Promise<Buffer> {
  const tpl = loadOmrTemplateV1();

  if (input.totalQuestions < 1 || input.totalQuestions > tpl.answer_grid.max_questions) {
    throw new Error(`Template ${tpl.template_version} supports 1–${tpl.answer_grid.max_questions} questions.`);
  }

  const qrPngBuffer = await QRCode.toBuffer(input.signedQrString, {
    type: "png",
    errorCorrectionLevel: "M",
    margin: 1,
    width: 300,
    color: { dark: "#000000", light: "#FFFFFF" },
  });

  return renderDocToBuffer((doc) => {
    // 1. White page background
    doc.rect(0, 0, mm(tpl.page.width_mm), mm(tpl.page.height_mm)).fill("#FFFFFF");

    // 2. Four crisp black square fiducial markers at the exact corners
    doc.fillColor("#000000");
    for (const marker of Object.values(tpl.fiducial_markers)) {
      doc.rect(mm(marker.x_mm), mm(marker.y_mm), mm(marker.size_mm), mm(marker.size_mm)).fill("#000000");
    }

    // 3. Header Band
    const hdr = tpl.header_region;
    doc
      .rect(mm(hdr.x_mm), mm(hdr.y_mm), mm(hdr.width_mm), mm(hdr.height_mm))
      .lineWidth(0.75)
      .strokeColor("#0F172A")
      .stroke();

    doc
      .fillColor("#1E3A8A")
      .font("Helvetica-Bold")
      .fontSize(14)
      .text("GanitSathi", mm(hdr.x_mm + 4), mm(hdr.y_mm + 3), { lineBreak: false });

    doc
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .fontSize(10)
      .text(input.institutionName, mm(hdr.x_mm + 34), mm(hdr.y_mm + 3.5), {
        width: mm(hdr.width_mm - 72),
        ellipsis: true,
        lineBreak: false,
      });

    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(7.5)
      .text(`Code: ${input.institutionCode}`, mm(hdr.x_mm + hdr.width_mm - 34), mm(hdr.y_mm + 4), {
        width: mm(30),
        align: "right",
        lineBreak: false,
      });

    doc
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .fontSize(10.5)
      .text(input.examTitle, mm(hdr.x_mm + 4), mm(hdr.y_mm + 11), {
        width: mm(hdr.width_mm - 8),
        ellipsis: true,
        lineBreak: false,
      });

    doc
      .fillColor("#334155")
      .font("Helvetica")
      .fontSize(8.5)
      .text(
        `Exam Code: ${input.examCode}   |   Subject: Mathematics (MSB)   |   Std ${input.standardNumber} – Div ${input.division}   |   Questions: ${input.totalQuestions}`,
        mm(hdr.x_mm + 4),
        mm(hdr.y_mm + 17.5),
        { width: mm(hdr.width_mm - 8), lineBreak: false },
      );

    // Explicit print-at-100% warning strip
    doc
      .rect(mm(hdr.x_mm), mm(hdr.y_mm + 23), mm(hdr.width_mm), mm(7))
      .fill("#F1F5F9");
    doc
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .text(
        "PRINT AT 100% ACTUAL SIZE — DO NOT FIT TO PAGE",
        mm(hdr.x_mm),
        mm(hdr.y_mm + 25),
        { width: mm(hdr.width_mm), align: "center", lineBreak: false },
      );

    // 4. 3-Column Numeric Roll-Number Bubble Grid (0–9 per column; preserves leading zeroes like "015")
    const rollBox = tpl.roll_number_grid.region;
    doc
      .rect(mm(rollBox.x_mm), mm(rollBox.y_mm), mm(rollBox.width_mm), mm(rollBox.height_mm))
      .lineWidth(0.75)
      .strokeColor("#0F172A")
      .stroke();

    doc
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .fontSize(8)
      .text("ROLL NUMBER", mm(rollBox.x_mm), mm(rollBox.y_mm + 2), {
        width: mm(rollBox.width_mm),
        align: "center",
        lineBreak: false,
      });

    for (const col of tpl.roll_number_grid.columns) {
      // Write-in square box for human reference
      doc
        .rect(
          mm(col.write_box.x_mm),
          mm(col.write_box.y_mm),
          mm(col.write_box.width_mm),
          mm(col.write_box.height_mm),
        )
        .lineWidth(0.7)
        .strokeColor("#0F172A")
        .stroke();

      for (const bubble of col.digits) {
        doc
          .circle(mm(bubble.center_x_mm), mm(bubble.center_y_mm), mm(bubble.radius_mm))
          .lineWidth(0.7)
          .strokeColor("#0F172A")
          .stroke();

        doc
          .fillColor("#334155")
          .font("Helvetica-Bold")
          .fontSize(6.5)
          .text(
            bubble.digit,
            mm(bubble.center_x_mm - bubble.radius_mm),
            mm(bubble.center_y_mm - 1.15),
            { width: mm(bubble.radius_mm * 2), align: "center", lineBreak: false },
          );
      }
    }

    // 5. Instructions Box
    const inst = tpl.instructions_region;
    doc
      .rect(mm(inst.x_mm), mm(inst.y_mm), mm(inst.width_mm), mm(inst.height_mm))
      .lineWidth(0.6)
      .strokeColor("#64748B")
      .stroke();

    doc
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .fontSize(8)
      .text("INSTRUCTIONS", mm(inst.x_mm + 3), mm(inst.y_mm + 2.5), { lineBreak: false });

    const lines = [
      "1. Use black or blue ballpoint pen only.",
      "2. Darken the bubble completely.",
      "3. Fill all 3 Roll Number columns",
      "   including leading zeroes (e.g. 015).",
      "4. Mark ONLY ONE option (A–D) per",
      "   question. Multiple marks go to",
      "   manual review.",
      "5. Do NOT fold, staple, or write over",
      "   the 4 black corner squares or QR.",
    ];
    doc.fillColor("#334155").font("Helvetica").fontSize(7.5);
    let ly = inst.y_mm + 10;
    for (const line of lines) {
      doc.text(line, mm(inst.x_mm + 3), mm(ly), { width: mm(inst.width_mm - 6), lineBreak: false });
      ly += 4.6;
    }

    // Visual example bubble row
    doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(7).text("Correct mark:", mm(inst.x_mm + 3), mm(inst.y_mm + 57), { lineBreak: false });
    doc.circle(mm(inst.x_mm + 26), mm(inst.y_mm + 58.2), mm(2.0)).fill("#0F172A");
    doc.fillColor("#64748B").font("Helvetica").fontSize(7).text("Avoid:", mm(inst.x_mm + 32), mm(inst.y_mm + 57), { lineBreak: false });
    doc.circle(mm(inst.x_mm + 44), mm(inst.y_mm + 58.2), mm(2.0)).lineWidth(0.7).strokeColor("#0F172A").stroke();
    doc.moveTo(mm(inst.x_mm + 42.8), mm(inst.y_mm + 57)).lineTo(mm(inst.x_mm + 45.2), mm(inst.y_mm + 59.4)).lineWidth(0.7).stroke();

    // 6. Signed QR Code Region (NO PII inside QR)
    const qrBox = tpl.qr_region.region;
    const qrImg = tpl.qr_region.image;
    doc
      .rect(mm(qrBox.x_mm), mm(qrBox.y_mm), mm(qrBox.width_mm), mm(qrBox.height_mm))
      .lineWidth(0.75)
      .strokeColor("#0F172A")
      .stroke();

    doc.image(qrPngBuffer, mm(qrImg.x_mm), mm(qrImg.y_mm), {
      width: mm(qrImg.width_mm),
      height: mm(qrImg.height_mm),
    });

    doc
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .fontSize(7)
      .text("SHEET SERIAL", mm(qrBox.x_mm), mm(qrBox.y_mm + 41), {
        width: mm(qrBox.width_mm),
        align: "center",
        lineBreak: false,
      });
    doc
      .fillColor("#1E3A8A")
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .text(input.sheetSerial, mm(qrBox.x_mm + 1), mm(qrBox.y_mm + 45.5), {
        width: mm(qrBox.width_mm - 2),
        align: "center",
        lineBreak: false,
      });
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(6.5)
      .text(`Template ${tpl.template_version} • Signed QR`, mm(qrBox.x_mm), mm(qrBox.y_mm + 52.5), {
        width: mm(qrBox.width_mm),
        align: "center",
        lineBreak: false,
      });
    doc
      .fillColor("#64748B")
      .font("Helvetica")
      .fontSize(6)
      .text("No student PII in QR", mm(qrBox.x_mm), mm(qrBox.y_mm + 57), {
        width: mm(qrBox.width_mm),
        align: "center",
        lineBreak: false,
      });

    // 7. Single-Correct MCQ Answer Bubbles Grid (A, B, C, D) matching exam.totalQuestions
    const grid = tpl.answer_grid.region;
    doc
      .rect(mm(grid.x_mm), mm(grid.y_mm), mm(grid.width_mm), mm(grid.height_mm))
      .lineWidth(0.75)
      .strokeColor("#0F172A")
      .stroke();

    // Column headers (Q#   A   B   C   D)
    const activeColumns = Math.ceil(input.totalQuestions / tpl.answer_grid.rows_per_column);
    for (let c = 0; c < activeColumns; c += 1) {
      const ox = tpl.answer_grid.column_origins_x_mm[c];
      if (ox === undefined) continue;
      doc
        .fillColor("#0F172A")
        .font("Helvetica-Bold")
        .fontSize(7.5)
        .text("Q#", mm(ox), mm(grid.y_mm + 3), { width: mm(9), align: "left", lineBreak: false });

      for (const opt of ["A", "B", "C", "D"] as const) {
        const dx = tpl.answer_grid.option_offsets_x_mm[opt];
        doc.text(opt, mm(ox + dx - 3), mm(grid.y_mm + 3), {
          width: mm(6),
          align: "center",
          lineBreak: false,
        });
      }
    }

    // Divider line under column headers
    doc
      .moveTo(mm(grid.x_mm), mm(grid.y_mm + 7.5))
      .lineTo(mm(grid.x_mm + grid.width_mm), mm(grid.y_mm + 7.5))
      .lineWidth(0.5)
      .strokeColor("#CBD5E1")
      .stroke();

    // Render bubbles strictly for 1..input.totalQuestions using template coordinates
    for (let i = 0; i < input.totalQuestions; i += 1) {
      const q = tpl.answer_grid.questions[i];
      if (!q) break;

      doc
        .fillColor("#0F172A")
        .font("Helvetica-Bold")
        .fontSize(8)
        .text(String(q.question_number).padStart(2, "0"), mm(q.label_x_mm), mm(q.center_y_mm - 1.4), {
          width: mm(9),
          align: "left",
          lineBreak: false,
        });

      for (const opt of ["A", "B", "C", "D"] as const) {
        const b = q.options[opt];
        doc
          .circle(mm(b.center_x_mm), mm(b.center_y_mm), mm(b.radius_mm))
          .lineWidth(0.75)
          .strokeColor("#0F172A")
          .stroke();

        doc
          .fillColor("#475569")
          .font("Helvetica")
          .fontSize(6.5)
          .text(opt, mm(b.center_x_mm - b.radius_mm), mm(b.center_y_mm - 1.1), {
            width: mm(b.radius_mm * 2),
            align: "center",
            lineBreak: false,
          });
      }
    }

    // 8. Footer
    doc
      .fillColor("#64748B")
      .font("Helvetica")
      .fontSize(6.8)
      .text(
        `GanitSathi OMR Sheet • Template ${tpl.template_version} • Maharashtra State Board • Print at 100% scale`,
        mm(20),
        mm(273),
        { width: mm(170), align: "center", lineBreak: false },
      );
  });
}

export interface QuestionPaperPdfInput {
  institutionName: string;
  examTitle: string;
  examCode: string;
  standardNumber: number;
  division: string;
  totalMarks: number;
  // IMPORTANT: correctOption is intentionally omitted from this type so answer keys can NEVER leak!
  questions: Array<{
    questionNumber: number;
    questionText: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    marks: number;
  }>;
}

/**
 * Generates a clean printable A4 Question Paper PDF WITHOUT answer keys.
 */
export function buildQuestionPaperPdf(input: QuestionPaperPdfInput): Promise<Buffer> {
  return renderDocToBuffer((doc) => {
    const left = mm(18);
    const contentWidth = mm(210 - 36);
    const pageBottom = mm(275);

    const drawHeader = () => {
      doc
        .fillColor("#1E3A8A")
        .font("Helvetica-Bold")
        .fontSize(11)
        .text("GanitSathi • Maharashtra State Board", left, mm(16), {
          width: contentWidth,
          align: "center",
        });
      doc
        .fillColor("#0F172A")
        .font("Helvetica-Bold")
        .fontSize(15)
        .text(input.institutionName, left, mm(22), {
          width: contentWidth,
          align: "center",
        });
      doc
        .fillColor("#0F172A")
        .font("Helvetica-Bold")
        .fontSize(12)
        .text(input.examTitle, left, mm(30), {
          width: contentWidth,
          align: "center",
        });
      doc
        .fillColor("#334155")
        .font("Helvetica")
        .fontSize(9.5)
        .text(
          `Exam Code: ${input.examCode}   |   Subject: Mathematics   |   Std ${input.standardNumber} – Div ${input.division}   |   Total Marks: ${input.totalMarks}`,
          left,
          mm(38),
          { width: contentWidth, align: "center" },
        );

      doc
        .moveTo(left, mm(44))
        .lineTo(left + contentWidth, mm(44))
        .lineWidth(1)
        .strokeColor("#1E3A8A")
        .stroke();

      doc
        .fillColor("#475569")
        .font("Helvetica-Oblique")
        .fontSize(8.5)
        .text(
          "Instructions: All questions are single-correct MCQs (A–D). Mark your answers on the separate A4 OMR sheet.",
          left,
          mm(47),
          { width: contentWidth },
        );

      doc.y = mm(56);
    };

    drawHeader();

    for (const q of input.questions) {
      if (doc.y > pageBottom - mm(28)) {
        doc.addPage({ size: "A4", layout: "portrait", margin: 0 });
        doc.y = mm(18);
      }

      doc
        .fillColor("#0F172A")
        .font("Helvetica-Bold")
        .fontSize(10.5)
        .text(`Q${q.questionNumber}. ${q.questionText}`, left, doc.y, {
          width: contentWidth - mm(18),
        });

      const qStartY = doc.y - 12;
      doc
        .fillColor("#64748B")
        .font("Helvetica")
        .fontSize(8.5)
        .text(`[${q.marks} ${q.marks === 1 ? "mark" : "marks"}]`, left + contentWidth - mm(18), qStartY, {
          width: mm(18),
          align: "right",
        });

      doc.y = Math.max(doc.y + 3, qStartY + 16);
      const colW = contentWidth / 2 - mm(4);
      const optY1 = doc.y;
      doc.fillColor("#1E293B").font("Helvetica").fontSize(9.5);
      doc.text(`(A) ${q.optionA}`, left + mm(6), optY1, { width: colW });
      doc.text(`(B) ${q.optionB}`, left + mm(6) + colW + mm(4), optY1, { width: colW });
      const optY2 = Math.max(doc.y, optY1 + 14) + 2;
      doc.text(`(C) ${q.optionC}`, left + mm(6), optY2, { width: colW });
      doc.text(`(D) ${q.optionD}`, left + mm(6) + colW + mm(4), optY2, { width: colW });
      doc.y = Math.max(doc.y, optY2 + 14) + 10;
    }

    // Footer
    doc
      .fillColor("#64748B")
      .font("Helvetica")
      .fontSize(7.5)
      .text(
        `End of Question Paper • ${input.examCode} • GanitSathi`,
        left,
        mm(280),
        { width: contentWidth, align: "center" },
      );
  });
}
