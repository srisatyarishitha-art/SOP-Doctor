import os
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

def generate_pdf():
    pdf_filename = "sample_sop.pdf"
    doc = SimpleDocTemplate(pdf_filename, pagesize=letter,
                            rightMargin=72, leftMargin=72,
                            topMargin=72, bottomMargin=72)
    
    styles = getSampleStyleSheet()
    
    title_style = ParagraphStyle(
        'SOPTitle',
        parent=styles['Heading1'],
        fontSize=18,
        leading=22,
        spaceAfter=12
    )
    
    body_style = ParagraphStyle(
        'SOPBody',
        parent=styles['Normal'],
        fontSize=10,
        leading=14,
        spaceAfter=10
    )
    
    story = []
    
    story.append(Paragraph("<b>Standard Operating Procedure: Spectrophotometer Operation</b>", title_style))
    story.append(Spacer(1, 12))
    
    story.append(Paragraph("<b>Purpose:</b> This document outlines the step-by-step procedure for using the laboratory Spectrophotometer to measure sample absorbance.", body_style))
    story.append(Spacer(1, 10))
    
    story.append(Paragraph("<b>Step 1: Warm-up Spectrophotometer</b><br/>Turn on the main power switch of the Spectrophotometer. Allow the machine to warm up for 15 minutes to stabilize the light source and detector before starting any calibration.", body_style))
    story.append(Spacer(1, 10))
    
    story.append(Paragraph("<b>Step 2: Calibrate the Instrument</b><br/>Open the chamber cover. Insert a blank cuvette containing distilled water into the cuvette holder. Close the cover and press the 'Zero' button to calibrate.", body_style))
    story.append(Spacer(1, 10))
    
    story.append(Paragraph("<b>Step 3: Set Wavelength</b><br/>Turn the wavelength selector dial on the Spectrophotometer to the target wavelength required for your sample (e.g., 540nm). Make sure the reading matches your requirements.", body_style))
    story.append(Spacer(1, 10))
    
    story.append(Paragraph("<b>Step 4: Place Sample and Read</b><br/>Remove the blank cuvette. Insert the sample cuvette filled with your colored reactant sample. Read the absorbance value displayed on the digital screen.", body_style))
    story.append(Spacer(1, 10))
    
    story.append(Paragraph("<b>Step 5: Clean and Power Off</b><br/>Remove the sample cuvette. Clean the cuvette chamber with lint-free wipes. Turn off the Spectrophotometer power switch.", body_style))
    
    doc.build(story)
    print(f"Successfully generated {pdf_filename}")

if __name__ == "__main__":
    generate_pdf()
