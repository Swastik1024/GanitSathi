import PDFDocument from "pdfkit";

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

export interface ClassReportPdfInput {
  institutionName: string;
  institutionCode: string;
  examId: string;
  examName: string;
  examCode: string;
  examDate: string;
  standardNumber: number;
  division: string;
  maxMarks: number;
  generatedAt: string;
  summary: {
    evaluatedCount: number;
    classAverage: number;
    highestScore: number;
    lowestScore: number;
  };
  rows: Array<{
    rollNumber: string;
    studentName: string;
    totalMarks: number;
    percentage: number;
    correctCount: number;
    incorrectCount: number;
    blankCount: number;
  }>;
}

export function buildClassResultPdf(input: ClassReportPdfInput): Promise<Buffer> {
  return renderDocToBuffer((doc) => {
    const left = mm(14);
    const width = mm(210 - 28);
    const pageBottom = mm(278);

    const drawHeader = () => {
      doc
        .fillColor("#1E3A8A")
        .font("Helvetica-Bold")
        .fontSize(10)
        .text("GanitSathi • Class Result Report", left, mm(13), { width, align: "left" });
      doc
        .fillColor("#64748B")
        .font("Helvetica")
        .fontSize(7.5)
        .text(`Generated: ${input.generatedAt}`, left, mm(13.5), { width, align: "right" });

      doc
        .fillColor("#0F172A")
        .font("Helvetica-Bold")
        .fontSize(15)
        .text(input.institutionName, left, mm(20), { width });
      doc
        .fillColor("#334155")
        .font("Helvetica-Bold")
        .fontSize(11)
        .text(`${input.examName} (${input.examCode})`, left, mm(27), { width });
      doc
        .fillColor("#475569")
        .font("Helvetica")
        .fontSize(8.5)
        .text(
          `Code: ${input.institutionCode}  |  Std ${input.standardNumber} – Div ${input.division}  |  Exam Date: ${input.examDate}  |  Max Marks: ${input.maxMarks}`,
          left,
          mm(34),
          { width },
        );
      doc
        .fillColor("#64748B")
        .font("Helvetica")
        .fontSize(7.5)
        .text(`Exam ID: ${input.examId}`, left, mm(39), { width });

      // Summary bar
      doc.rect(left, mm(45), width, mm(14)).fill("#F8FAFC");
      doc.rect(left, mm(45), width, mm(14)).lineWidth(0.6).strokeColor("#CBD5E1").stroke();
      const boxW = width / 4;
      const cards = [
        ["Evaluated", String(input.summary.evaluatedCount)],
        ["Class Average", `${input.summary.classAverage.toFixed(2)} / ${input.maxMarks}`],
        ["Highest Score", `${input.summary.highestScore.toFixed(2)}`],
        ["Lowest Score", `${input.summary.lowestScore.toFixed(2)}`],
      ];
      cards.forEach(([label, val], idx) => {
        const bx = left + idx * boxW + mm(3);
        doc.fillColor("#64748B").font("Helvetica").fontSize(7).text(label ?? "", bx, mm(47.5));
        doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(10).text(val ?? "", bx, mm(51.5));
      });

      doc.y = mm(65);
    };

    const drawTableHeader = () => {
      const y = doc.y;
      doc.rect(left, y, width, mm(7.5)).fill("#1E3A8A");
      doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(8);
      doc.text("Roll", left + mm(2), y + mm(2), { width: mm(16) });
      doc.text("Student Name", left + mm(20), y + mm(2), { width: mm(66) });
      doc.text("Marks", left + mm(88), y + mm(2), { width: mm(24), align: "right" });
      doc.text("%", left + mm(114), y + mm(2), { width: mm(18), align: "right" });
      doc.text("Correct", left + mm(134), y + mm(2), { width: mm(15), align: "center" });
      doc.text("Wrong", left + mm(150), y + mm(2), { width: mm(15), align: "center" });
      doc.text("Blank", left + mm(166), y + mm(2), { width: mm(14), align: "center" });
      doc.y = y + mm(7.5);
    };

    drawHeader();
    drawTableHeader();

    input.rows.forEach((row, idx) => {
      if (doc.y + mm(7) > pageBottom) {
        doc.addPage({ size: "A4", layout: "portrait", margin: 0 });
        doc.y = mm(16);
        drawTableHeader();
      }

      const y = doc.y;
      if (idx % 2 === 1) {
        doc.rect(left, y, width, mm(6.8)).fill("#F8FAFC");
      }
      doc.fillColor("#0F172A").font("Helvetica").fontSize(8.2);
      doc.text(row.rollNumber, left + mm(2), y + mm(1.8), { width: mm(16) });
      doc.text(row.studentName, left + mm(20), y + mm(1.8), { width: mm(66), ellipsis: true });
      doc.text(`${row.totalMarks} / ${input.maxMarks}`, left + mm(88), y + mm(1.8), { width: mm(24), align: "right" });
      doc.text(`${row.percentage.toFixed(1)}%`, left + mm(114), y + mm(1.8), { width: mm(18), align: "right" });
      doc.fillColor("#047857").text(String(row.correctCount), left + mm(134), y + mm(1.8), { width: mm(15), align: "center" });
      doc.fillColor("#B91C1C").text(String(row.incorrectCount), left + mm(150), y + mm(1.8), { width: mm(15), align: "center" });
      doc.fillColor("#475569").text(String(row.blankCount), left + mm(166), y + mm(1.8), { width: mm(14), align: "center" });
      doc.moveTo(left, y + mm(6.8)).lineTo(left + width, y + mm(6.8)).lineWidth(0.3).strokeColor("#E2E8F0").stroke();
      doc.y = y + mm(6.8);
    });

    if (input.rows.length === 0) {
      doc.fillColor("#64748B").font("Helvetica-Oblique").fontSize(9).text(
        "No finalized student results available for this exam yet.",
        left,
        doc.y + mm(8),
        { width, align: "center" },
      );
    }

    doc
      .fillColor("#64748B")
      .font("Helvetica")
      .fontSize(7)
      .text(
        `Confidential School Record • ${input.institutionCode} • Exam ID: ${input.examId} • Generated ${input.generatedAt}`,
        left,
        mm(284),
        { width, align: "center" },
      );
  });
}

export interface StudentReportPdfInput {
  institutionName: string;
  institutionCode: string;
  examId: string;
  examName: string;
  examCode: string;
  examDate: string;
  standardNumber: number;
  division: string;
  maxMarks: number;
  generatedAt: string;
  student: {
    studentName: string;
    rollNumber: string;
    omrCode: string;
    internalStudentCode: string | null;
  };
  result: {
    totalMarks: number;
    percentage: number;
    correctCount: number;
    incorrectCount: number;
    blankCount: number;
  };
  questionResponses: Array<{
    questionNumber: number;
    topic: string;
    selectedOption: string | null;
    correctOption: string;
    status: "CORRECT" | "INCORRECT" | "BLANK";
    marksAwarded: number;
    maxMarks: number;
  }>;
}

export function buildStudentResultPdf(input: StudentReportPdfInput): Promise<Buffer> {
  return renderDocToBuffer((doc) => {
    const left = mm(14);
    const width = mm(210 - 28);
    const pageBottom = mm(278);

    doc
      .fillColor("#1E3A8A")
      .font("Helvetica-Bold")
      .fontSize(10)
      .text("GanitSathi • Individual Student Result Report", left, mm(13), { width });
    doc
      .fillColor("#64748B")
      .font("Helvetica")
      .fontSize(7.5)
      .text(`Generated: ${input.generatedAt}`, left, mm(13.5), { width, align: "right" });

    doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(15).text(input.institutionName, left, mm(20), { width });
    doc
      .fillColor("#334155")
      .font("Helvetica-Bold")
      .fontSize(11)
      .text(`${input.examName} (${input.examCode})`, left, mm(27), { width });
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(8.5)
      .text(
        `Std ${input.standardNumber} – Div ${input.division}  |  Exam Date: ${input.examDate}  |  Exam ID: ${input.examId}`,
        left,
        mm(33.5),
        { width },
      );

    // Student details card
    doc.rect(left, mm(41), width, mm(18)).fill("#F8FAFC");
    doc.rect(left, mm(41), width, mm(18)).lineWidth(0.6).strokeColor("#CBD5E1").stroke();
    doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(10.5).text(input.student.studentName, left + mm(4), mm(44));
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(8.5)
      .text(
        `Roll Number: ${input.student.rollNumber}   |   OMR Code: ${input.student.omrCode}   |   Student Code: ${input.student.internalStudentCode ?? "—"}`,
        left + mm(4),
        mm(51),
      );

    // Score summary row
    doc.rect(left, mm(63), width, mm(16)).fill("#EFF6FF");
    doc.rect(left, mm(63), width, mm(16)).lineWidth(0.6).strokeColor("#93C5FD").stroke();
    const boxW = width / 5;
    const stats = [
      ["Score", `${input.result.totalMarks} / ${input.maxMarks}`],
      ["Percentage", `${input.result.percentage.toFixed(1)}%`],
      ["Correct", String(input.result.correctCount)],
      ["Incorrect", String(input.result.incorrectCount)],
      ["Blank", String(input.result.blankCount)],
    ];
    stats.forEach(([label, val], idx) => {
      const bx = left + idx * boxW + mm(3);
      doc.fillColor("#1E3A8A").font("Helvetica").fontSize(7).text(label ?? "", bx, mm(66));
      doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(10.5).text(val ?? "", bx, mm(70.5));
    });

    doc.y = mm(86);
    doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(9.5).text("Question-wise Response & Topic Summary", left, doc.y);
    doc.y += mm(6);

    const drawTableHeader = () => {
      const y = doc.y;
      doc.rect(left, y, width, mm(7.2)).fill("#1E3A8A");
      doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(7.8);
      doc.text("Q#", left + mm(2), y + mm(2), { width: mm(10) });
      doc.text("Topic", left + mm(14), y + mm(2), { width: mm(68) });
      doc.text("Marked", left + mm(84), y + mm(2), { width: mm(18), align: "center" });
      doc.text("Correct", left + mm(104), y + mm(2), { width: mm(18), align: "center" });
      doc.text("Status", left + mm(124), y + mm(2), { width: mm(28), align: "center" });
      doc.text("Marks", left + mm(154), y + mm(2), { width: mm(24), align: "right" });
      doc.y = y + mm(7.2);
    };

    drawTableHeader();

    input.questionResponses.forEach((qr, idx) => {
      if (doc.y + mm(6.8) > pageBottom) {
        doc.addPage({ size: "A4", layout: "portrait", margin: 0 });
        doc.y = mm(16);
        drawTableHeader();
      }
      const y = doc.y;
      if (idx % 2 === 1) {
        doc.rect(left, y, width, mm(6.5)).fill("#F8FAFC");
      }
      doc.fillColor("#0F172A").font("Helvetica").fontSize(8);
      doc.text(`Q${String(qr.questionNumber).padStart(2, "0")}`, left + mm(2), y + mm(1.6), { width: mm(10) });
      doc.text(qr.topic, left + mm(14), y + mm(1.6), { width: mm(68), ellipsis: true });
      doc.text(qr.selectedOption ?? "—", left + mm(84), y + mm(1.6), { width: mm(18), align: "center" });
      doc.text(qr.correctOption, left + mm(104), y + mm(1.6), { width: mm(18), align: "center" });
      const statusColor =
        qr.status === "CORRECT" ? "#047857" : qr.status === "INCORRECT" ? "#B91C1C" : "#475569";
      doc.fillColor(statusColor).font("Helvetica-Bold").text(qr.status, left + mm(124), y + mm(1.6), { width: mm(28), align: "center" });
      doc.fillColor("#0F172A").font("Helvetica").text(`${qr.marksAwarded} / ${qr.maxMarks}`, left + mm(154), y + mm(1.6), { width: mm(24), align: "right" });
      doc.moveTo(left, y + mm(6.5)).lineTo(left + width, y + mm(6.5)).lineWidth(0.3).strokeColor("#E2E8F0").stroke();
      doc.y = y + mm(6.5);
    });

    doc
      .fillColor("#64748B")
      .font("Helvetica")
      .fontSize(7)
      .text(
        `Confidential Student Report • ${input.institutionCode} • Roll ${input.student.rollNumber} • Generated ${input.generatedAt}`,
        left,
        mm(284),
        { width, align: "center" },
      );
  });
}
