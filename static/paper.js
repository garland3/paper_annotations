// paper.js
import { validateApiKey, sendQuestion, generateEmbeddings } from './api.js';

let currentSelection = null;
let annotations = [];
let apiKey = '';
let apiUrl = 'https://api.openai.com/v1';
let modelName = 'gpt-4o-mini';
let paperContent;
let annotationForm;
let annotationText;

// Ensure `paperName` is accessible within this module
const paperName = window.paperName || 'default_paper';

document.addEventListener('DOMContentLoaded', () => {
    // Initialize DOM elements
    paperContent = document.getElementById('paperContent');
    annotationForm = document.getElementById('annotationForm');
    annotationText = document.getElementById('annotationText');

    loadConfig();
    loadAnnotationsFromServer();

    // Set up event listeners
    setupEventListeners();
});

/**
 * Loads configuration settings from localStorage.
 */
function loadConfig() {
    apiKey = localStorage.getItem('apiKey') || '';
    apiUrl = localStorage.getItem('apiUrl') || 'https://api.openai.com/v1';
    modelName = localStorage.getItem('modelName') || 'gpt-4o-mini';
    document.getElementById('apiKey').value = apiKey;
    document.getElementById('apiUrl').value = apiUrl;
    document.getElementById('modelName').value = modelName;
}

/**
 * Saves configuration settings to localStorage.
 */
function saveConfig() {
    apiKey = document.getElementById('apiKey').value.trim();
    apiUrl = document.getElementById('apiUrl').value.trim();
    modelName = document.getElementById('modelName').value.trim();
    localStorage.setItem('apiKey', apiKey);
    localStorage.setItem('apiUrl', apiUrl);
    localStorage.setItem('modelName', modelName);
    alert('Configuration saved!');
}

/**
 * Fetches annotations from the server and loads them.
 */
function loadAnnotationsFromServer() {
    fetch(`/annotations/${encodeURIComponent(paperName)}`)
        .then(response => response.json())
        .then(data => {
            annotations = data;
            // Delay to ensure the page is fully rendered
            setTimeout(loadAnnotations, 500);
        })
        .catch(error => console.error("Error loading annotations from server:", error));
}

/**
 * Sets up all necessary event listeners.
 */
function setupEventListeners() {
    // Selection events
    paperContent.addEventListener('mouseup', showAnnotationForm);

    // Button events
    document.getElementById('clearAnnotations').addEventListener('click', clearAnnotations);
    document.getElementById('saveAnnotationBtn').addEventListener('click', handleSaveAnnotation);
    document.getElementById('askAIBtn').addEventListener('click', window.askAI);
    document.getElementById('cancelAnnotationBtn').addEventListener('click', cancelAnnotation);
    document.getElementById('saveConfig').addEventListener('click', saveConfig);
    document.getElementById('downloadAnnotations').addEventListener('click', downloadAnnotations);
    document.getElementById('loadAnnotationsButton').addEventListener('click', () => {
        document.getElementById('loadAnnotations').click();
    });
    document.getElementById('loadAnnotations').addEventListener('change', loadAnnotationsFromFile);
}

/**
 * Handles the save annotation button click, determining whether to save or update.
 */
function handleSaveAnnotation() {
    const saveButton = this;
    if (saveButton.dataset.action === 'update') {
        updateAnnotation(parseInt(saveButton.dataset.id, 10));
    } else {
        saveAnnotation();
    }
}

/**
 * Loads annotations from localStorage and applies them to the document.
 */
function loadAnnotations() {
    console.log("Loading annotations");
    const savedAnnotations = localStorage.getItem(`annotations_${paperName}`);
    if (savedAnnotations) {
        annotations = JSON.parse(savedAnnotations);
        console.log("Loaded annotations from localStorage:", annotations);
    }

    // Sort annotations by start position
    annotations.sort((a, b) => a.start - b.start);

    // Clear existing annotations
    clearExistingAnnotations();

    // Apply annotations
    annotations.forEach(annotation => {
        try {
            highlightText(annotation);
        } catch (error) {
            console.error(`Error loading annotation ${annotation.id}:`, error);
            // Remove faulty annotation to prevent recurring errors
            annotations = annotations.filter(a => a.id !== annotation.id);
            localStorage.setItem(`annotations_${paperName}`, JSON.stringify(annotations));
        }
    });
}

/**
 * Saves the current annotations array to the server.
 */
function saveAnnotationsToServer() {
    fetch(`/annotations/${encodeURIComponent(paperName)}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey,
        },
        body: JSON.stringify(annotations),
    })
    .then(response => response.json())
    .then(data => console.log('Annotations saved to server:', data))
    .catch(error => console.error('Error saving annotations to server:', error));
}

/**
 * Displays the annotation form near the selected text.
 * @param {MouseEvent} event - The mouse event triggering the selection.
 */
function showAnnotationForm(event) {
    const selection = window.getSelection();
    if (selection.isCollapsed || selection.toString().length === 0) {
        return;
    }

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    currentSelection = {
        text: selection.toString(),
        start: getCharacterOffsetWithin(range.startContainer, range.startOffset),
        end: getCharacterOffsetWithin(range.endContainer, range.endOffset),
        range: range.cloneRange()
    };

    // Display the annotation form near the selection
    annotationForm.style.display = 'block';
    annotationForm.style.top = `${rect.bottom + window.scrollY + 5}px`;
    annotationForm.style.left = `${rect.left + window.scrollX}px`;

    // Adjust form position if it goes beyond the viewport
    const formRect = annotationForm.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (formRect.right > viewportWidth) {
        annotationForm.style.left = `${viewportWidth - formRect.width - 20}px`;
    }

    if (formRect.bottom > viewportHeight) {
        annotationForm.style.top = `${rect.top + window.scrollY - formRect.height - 10}px`;
    }

    // Focus on the textarea
    annotationText.focus();

    // Add event listener for Ctrl+Enter
    annotationText.addEventListener('keydown', handleCtrlEnter);
}

/**
 * Handles the Ctrl+Enter keypress to save annotations.
 * @param {KeyboardEvent} event - The keyboard event.
 */
function handleCtrlEnter(event) {
    if (event.ctrlKey && event.key === 'Enter') {
        event.preventDefault();
        saveAnnotation();
    }
}

/**
 * Saves a new annotation based on the current selection and input.
 */
function saveAnnotation() {
    const annotationTextValue = annotationText.value.trim();
    if (annotationTextValue && currentSelection) {
        // Check for overlapping annotations
        if (annotations.some(a => !(currentSelection.end <= a.start || currentSelection.start >= a.end))) {
            alert('Selected text overlaps with an existing annotation.');
            return;
        }

        const annotation = {
            id: Date.now(),
            text: currentSelection.text,
            note: annotationTextValue,
            start: currentSelection.start,
            end: currentSelection.end
        };

        annotations.push(annotation);
        annotations.sort((a, b) => a.start - b.start);
        localStorage.setItem(`annotations_${paperName}`, JSON.stringify(annotations));

        // Highlight the text and add to annotations panel
        highlightText(annotation);

        cancelAnnotation();
        saveAnnotationsToServer();
    } else {
        alert('Please enter a note for the annotation.');
    }
}

/**
 * Highlights the text corresponding to an annotation.
 * @param {Object} annotation - The annotation object.
 */
function highlightText(annotation) {
    const range = new Range();
    const startNodeInfo = findTextNode(paperContent, annotation.start);
    const endNodeInfo = findTextNode(paperContent, annotation.end);

    if (startNodeInfo && endNodeInfo) {
        try {
            range.setStart(startNodeInfo.node, startNodeInfo.offset);
            range.setEnd(endNodeInfo.node, endNodeInfo.offset);

            // Ensure commonAncestorContainer is an Element
            let ancestor = range.commonAncestorContainer;
            if (ancestor.nodeType !== Node.ELEMENT_NODE) {
                ancestor = ancestor.parentElement;
            }

            // Check for existing highlights to prevent overlaps
            if (ancestor && ancestor.querySelector('.highlight')) {
                throw new Error('Overlapping annotations are not allowed.');
            }

            // Create highlight span
            const highlightSpan = document.createElement('span');
            highlightSpan.className = 'highlight';
            highlightSpan.id = `highlight-${annotation.id}`;
            highlightSpan.textContent = range.toString(); // Preserve the text

            // Insert the highlight
            range.deleteContents();
            range.insertNode(highlightSpan);

            // Create a structured annotation in the annotations panel
            const visibleAnnotations = document.getElementById('visibleAnnotations');
            const annotationSection = document.createElement('section');
            annotationSection.className = 'annotation-section';
            annotationSection.id = `annotation-section-${annotation.id}`;
            annotationSection.innerHTML = `
                <h3>Note</h3>
                <textarea id="note-content-${annotation.id}" rows="4">${escapeHTML(annotation.note)}</textarea>
                <div class="annotation-buttons">
                    <button onclick="window.updateAnnotation(${annotation.id})" class="btn btn-primary">Update</button>
                    <button onclick="window.deleteAnnotation(${annotation.id})" class="btn btn-danger">Delete</button>
                    <button onclick="window.scrollToHighlight(${annotation.id})" class="btn btn-secondary">Go to Highlight</button>
                </div>
            `;
            visibleAnnotations.appendChild(annotationSection);
        } catch (error) {
            console.error(`Error highlighting annotation ${annotation.id}:`, error);
            // Remove faulty annotation to prevent recurring errors
            annotations = annotations.filter(a => a.id !== annotation.id);
            localStorage.setItem(`annotations_${paperName}`, JSON.stringify(annotations));
        }
    } else {
        console.warn(`Invalid annotation positions for annotation ${annotation.id}`);
        // Remove the faulty annotation from storage
        annotations = annotations.filter(a => a.id !== annotation.id);
        localStorage.setItem(`annotations_${paperName}`, JSON.stringify(annotations));
    }
}

/**
 * Scrolls to the highlighted text corresponding to an annotation.
 * @param {number} id - The annotation ID.
 */
function scrollToHighlight(id) {
    const highlightElement = document.getElementById(`highlight-${id}`);
    if (highlightElement) {
        highlightElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Add temporary highlight effect
        highlightElement.classList.add('active-highlight');
        setTimeout(() => {
            highlightElement.classList.remove('active-highlight');
        }, 2000);
    }
}

/**
 * Updates an existing annotation's note.
 * @param {number} id - The annotation ID.
 */
function updateAnnotation(id) {
    const noteContent = document.getElementById(`note-content-${id}`);
    const newNote = noteContent.value.trim();
    if (newNote) {
        const annotation = annotations.find(a => a.id === id);
        if (annotation) {
            annotation.note = newNote;
            localStorage.setItem(`annotations_${paperName}`, JSON.stringify(annotations));
            saveAnnotationsToServer();
            alert('Annotation updated!');
        }
    } else {
        alert('Annotation note cannot be empty.');
    }
}

/**
 * Deletes an annotation and removes its highlight and panel entry.
 * @param {number} id - The annotation ID.
 */
function deleteAnnotation(id) {
    if (confirm('Are you sure you want to delete this annotation?')) {
        annotations = annotations.filter(a => a.id !== id);
        localStorage.setItem(`annotations_${paperName}`, JSON.stringify(annotations));

        // Remove highlight from main content
        const highlightElement = document.getElementById(`highlight-${id}`);
        if (highlightElement) {
            const parent = highlightElement.parentNode;
            parent.replaceChild(document.createTextNode(highlightElement.textContent), highlightElement);
        }

        // Remove annotation section from annotations panel
        const annotationSection = document.getElementById(`annotation-section-${id}`);
        if (annotationSection) {
            annotationSection.remove();
        }

        saveAnnotationsToServer();
    }
}

/**
 * Finds the text node and offset corresponding to a character position.
 * @param {Node} node - The root node to search within.
 * @param {number} targetOffset - The character offset.
 * @returns {Object|null} - An object containing the node and offset, or null if not found.
 */
function findTextNode(node, targetOffset) {
    if (node.nodeType === Node.TEXT_NODE) {
        if (targetOffset <= node.length) {
            return { node: node, offset: targetOffset };
        } else {
            return { node: node, offset: node.length };
        }
    }

    let currentOffset = 0;
    for (let child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
            if (currentOffset + child.length >= targetOffset) {
                return { node: child, offset: targetOffset - currentOffset };
            }
            currentOffset += child.length;
        } else {
            const result = findTextNode(child, targetOffset - currentOffset);
            if (result) {
                return result;
            }
            currentOffset += child.textContent.length;
        }
    }

    return null;
}

/**
 * Clears all annotations from localStorage and the DOM.
 */
function clearAnnotations() {
    if (!confirm('Are you sure you want to clear all annotations?')) {
        return;
    }

    // Clear annotations from localStorage
    localStorage.removeItem(`annotations_${paperName}`);

    // Clear annotations array
    annotations = [];

    // Remove all highlight spans from the paper content
    const highlights = paperContent.querySelectorAll('.highlight');
    highlights.forEach(highlight => {
        const parent = highlight.parentNode;
        parent.replaceChild(document.createTextNode(highlight.textContent), highlight);
    });

    // Clear the annotations panel
    const annotationSections = document.querySelectorAll('.annotation-section');
    annotationSections.forEach(section => section.remove());

    saveAnnotationsToServer();
}

/**
 * Downloads the current annotations as a JSON file.
 */
function downloadAnnotations() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(annotations));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `${paperName}_annotations.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
}

/**
 * Loads annotations from a JSON file.
 * @param {Event} event - The file input change event.
 */
function loadAnnotationsFromFile(event) {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const content = e.target.result;
            try {
                const loadedAnnotations = JSON.parse(content);
                if (Array.isArray(loadedAnnotations)) {
                    annotations = loadedAnnotations;
                    localStorage.setItem(`annotations_${paperName}`, JSON.stringify(annotations));
                    clearExistingAnnotations();
                    loadAnnotations();
                    saveAnnotationsToServer();
                } else {
                    throw new Error('Invalid annotations format');
                }
            } catch (error) {
                console.error("Error parsing JSON:", error);
                alert('Failed to load annotations. Please ensure the file is valid.');
            }
        };
        reader.readAsText(file);
    }
}

/**
 * Clears existing annotations from the DOM and annotations panel.
 */
function clearExistingAnnotations() {
    // Remove all highlight spans
    const highlights = paperContent.querySelectorAll('.highlight');
    highlights.forEach(highlight => {
        const parent = highlight.parentNode;
        parent.replaceChild(document.createTextNode(highlight.textContent), highlight);
    });

    // Remove all annotation sections
    const annotationSections = document.querySelectorAll('.annotation-section');
    annotationSections.forEach(section => section.remove());
}

/**
 * Cancels the annotation process and hides the form.
 */
function cancelAnnotation() {
    annotationForm.style.display = 'none';
    annotationText.value = '';

    // Remove temporary highlight if any (not implemented in this code)
    // const tempHighlight = paperContent.querySelector('.temp-highlight');
    // if (tempHighlight) {
    //     const parent = tempHighlight.parentNode;
    //     parent.replaceChild(document.createTextNode(tempHighlight.textContent), tempHighlight);
    // }

    // Remove the Ctrl+Enter event listener
    annotationText.removeEventListener('keydown', handleCtrlEnter);

    // Reset the save button's data attributes
    const saveButton = document.querySelector('#annotationForm .btn-primary');
    saveButton.dataset.action = 'save';
    delete saveButton.dataset.id;

    currentSelection = null;
}

/**
 * Handles the AI question prompt and saves the AI's response as an annotation.
 */
window.askAI = async function() {
    if (!apiKey || !apiUrl || !modelName) {
        alert('Please set the API configuration first.');
        return;
    }

    if (!currentSelection) {
        alert('Please select some text first.');
        return;
    }

    const question = prompt("What would you like to ask about this highlighted text?");
    if (!question) return;

    try {
        // Get the full content of the paper
        const fullContent = paperContent.innerText;

        // Calculate the start and end indices for the context
        const contextStart = Math.max(0, currentSelection.start - 500);
        const contextEnd = Math.min(fullContent.length, currentSelection.end + 500);

        // Extract the context
        const context = fullContent.substring(contextStart, contextEnd);

        // Formulate the prompt
        const promptText = `<context>${context}</context>
<instructions>The user highlighted "${currentSelection.text}" and asked "${question}".
Please answer the user's question.</instructions>`;

        const response = await sendQuestion(apiKey, promptText, modelName);

        if (response && response.choices && response.choices.length > 0) {
            const answer = response.choices[0].text.trim();
            annotationText.value = answer;

            // Save the annotation
            saveAnnotation();
        } else {
            alert('No answer received from AI.');
        }
    } catch (error) {
        console.error('Error asking AI:', error);
        alert('An error occurred while asking the AI. Please try again.');
    }
};

/**
 * Makes certain functions globally accessible for inline event handlers.
 */
window.saveAnnotation = saveAnnotation;
window.cancelAnnotation = cancelAnnotation;
window.updateAnnotation = updateAnnotation;
window.deleteAnnotation = deleteAnnotation;
window.scrollToHighlight = scrollToHighlight;

/**
 * Utility function to get the character offset within a node.
 * @param {Node} node - The node to calculate the offset within.
 * @param {number} offset - The offset within the node.
 * @returns {number} - The total character offset.
 */
function getCharacterOffsetWithin(node, offset) {
    let chars = 0;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null, false);
    while(walker.nextNode()) {
        if(walker.currentNode === node) {
            return chars + offset;
        }
        chars += walker.currentNode.length;
    }
    return chars;
}

/**
 * Escapes HTML characters to prevent XSS attacks.
 * @param {string} text - The text to escape.
 * @returns {string} - The escaped text.
 */
function escapeHTML(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
