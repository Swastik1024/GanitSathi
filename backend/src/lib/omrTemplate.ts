import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface RectMm {
  x_mm: number;
  y_mm: number;
  width_mm: number;
  height_mm: number;
}

export interface FiducialMarker {
  name: string;
  x_mm: number;
  y_mm: number;
  size_mm: number;
  center_x_mm: number;
  center_y_mm: number;
  center_x_px: number;
  center_y_px: number;
}

export interface BubbleCoord {
  center_x_mm: number;
  center_y_mm: number;
  center_x_px: number;
  center_y_px: number;
  radius_mm: number;
  inner_roi_radius_mm: number;
}

export interface OmrTemplateCoords {
  template_version: string;
  description: string;
  print_instruction: string;
  page: {
    size: string;
    orientation: string;
    width_mm: number;
    height_mm: number;
    pt_per_mm: number;
    dpi_reference: number;
    px_per_mm: number;
    width_px: number;
    height_px: number;
  };
  fiducial_markers: {
    top_left: FiducialMarker;
    top_right: FiducialMarker;
    bottom_left: FiducialMarker;
    bottom_right: FiducialMarker;
  };
  header_region: RectMm;
  roll_number_grid: {
    region: RectMm;
    num_digits: number;
    bubble_radius_mm: number;
    inner_roi_radius_mm: number;
    columns: Array<{
      column_index: number;
      label: string;
      write_box: RectMm;
      digits: Array<BubbleCoord & { digit: string }>;
    }>;
  };
  instructions_region: RectMm;
  qr_region: {
    region: RectMm;
    image: RectMm;
  };
  answer_grid: {
    region: RectMm;
    max_questions: number;
    columns: number;
    rows_per_column: number;
    column_origins_x_mm: number[];
    option_offsets_x_mm: Record<"A" | "B" | "C" | "D", number>;
    start_y_mm: number;
    row_step_mm: number;
    bubble_radius_mm: number;
    inner_roi_radius_mm: number;
    questions: Array<{
      question_number: number;
      column: number;
      row: number;
      label_x_mm: number;
      center_y_mm: number;
      options: Record<"A" | "B" | "C" | "D", BubbleCoord>;
    }>;
  };
}

export const OMR_TEMPLATE_VERSION = "v1.0";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Resolve omr-service/template-v1.0-coords.json cleanly from both src/ and dist/
const COORDS_CANDIDATES = [
  path.resolve(__dirname, "../../../omr-service/template-v1.0-coords.json"),
  path.resolve(process.cwd(), "../omr-service/template-v1.0-coords.json"),
  path.resolve(process.cwd(), "omr-service/template-v1.0-coords.json"),
];

let cachedTemplate: OmrTemplateCoords | null = null;

export function loadOmrTemplateV1(): OmrTemplateCoords {
  if (cachedTemplate) return cachedTemplate;

  const foundPath = COORDS_CANDIDATES.find((candidate) => fs.existsSync(candidate));
  if (!foundPath) {
    throw new Error(
      `OMR template coordinate file template-v1.0-coords.json not found. Searched: ${COORDS_CANDIDATES.join(", ")}`,
    );
  }

  const raw = fs.readFileSync(foundPath, "utf8");
  cachedTemplate = JSON.parse(raw) as OmrTemplateCoords;
  return cachedTemplate;
}
